-- Bingo Familiar: tablas, reglas y funciones.
-- Todo vive en el esquema privado "bingo". Desde fuera solo se pueden llamar
-- las 5 funciones públicas del final; ellas validan quién llama y qué puede hacer.
-- Se puede ejecutar varias veces sin perder datos.

create schema if not exists bingo;

create table if not exists bingo.salas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  clave_admin text not null,
  nombre text not null,
  maximo int not null,
  aporte numeric(8,2) not null default 0,
  modo text not null default 'individual' check (modo in ('individual','equipos')),
  tam_equipo int not null default 3,
  reparto text not null default 'dividir' check (reparto in ('dividir','grupal')),
  cuenta int not null default 5,
  permitir_tarde boolean not null default false,
  fase text not null default 'lobby'
    check (fase in ('lobby','presentacion','jugando','pausa','verificando','ganador','fin')),
  turno int not null default 0,
  ronda int not null default 0,
  inicia_en timestamptz,
  version bigint not null default 1,
  creada timestamptz not null default now()
);

create table if not exists bingo.equipos (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references bingo.salas on delete cascade,
  nombre text not null,
  mascota text not null,
  orden int not null
);

create table if not exists bingo.jugadores (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references bingo.salas on delete cascade,
  clave text not null,
  nombre text not null,
  avatar text not null,
  pagado boolean not null default false,
  automatico boolean not null default true,
  listo boolean not null default false,
  equipo_id uuid references bingo.equipos on delete set null,
  visto timestamptz not null default now(),
  creado timestamptz not null default clock_timestamp()
);
create unique index if not exists jugador_nombre on bingo.jugadores (sala_id, lower(nombre));

create table if not exists bingo.turnos (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references bingo.salas on delete cascade,
  orden int not null,
  nombre text not null,
  premio numeric(8,2) not null default 0,
  premio_texto text not null default '',
  figura text not null,
  figura_nombre text not null,
  variantes jsonb not null,
  modalidad text not null default 'nueva' check (modalidad in ('nueva','continua')),
  max_ganadores int not null default 1,
  empate text not null default 'dividir' check (empate in ('dividir','primero','bola')),
  terminado boolean not null default false,
  unique (sala_id, orden)
);

create table if not exists bingo.cartones (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references bingo.salas on delete cascade,
  ronda int not null,
  jugador_id uuid references bingo.jugadores on delete cascade,
  equipo_id uuid references bingo.equipos on delete cascade,
  nums int[] not null,
  marcas int[] not null default '{}',
  unique (sala_id, ronda, nums),
  check ((jugador_id is null) <> (equipo_id is null))
);

create table if not exists bingo.extracciones (
  sala_id uuid not null references bingo.salas on delete cascade,
  ronda int not null,
  orden int not null,
  numero int not null check (numero between 1 and 75),
  primary key (sala_id, ronda, orden),
  unique (sala_id, ronda, numero)
);

create table if not exists bingo.ganadores (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references bingo.salas on delete cascade,
  turno_id uuid not null references bingo.turnos on delete cascade,
  carton_id uuid not null references bingo.cartones on delete cascade,
  nombre text not null,
  avatar text not null,
  integrantes jsonb not null default '[]',
  bolas int not null,
  cantado timestamptz,
  estado text not null default 'pendiente' check (estado in ('pendiente','confirmado','descartado')),
  bola_desempate int,
  monto numeric(8,2) not null default 0,
  entregado boolean not null default false,
  creado timestamptz not null default clock_timestamp(),
  unique (turno_id, carton_id)
);

create table if not exists bingo.historial (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references bingo.salas on delete cascade,
  fecha timestamptz not null default now(),
  resumen jsonb not null
);

create table if not exists bingo.bitacora (
  id bigint generated always as identity primary key,
  sala_id uuid not null references bingo.salas on delete cascade,
  momento timestamptz not null default clock_timestamp(),
  texto text not null
);

alter table bingo.salas enable row level security;
alter table bingo.equipos enable row level security;
alter table bingo.jugadores enable row level security;
alter table bingo.turnos enable row level security;
alter table bingo.cartones enable row level security;
alter table bingo.extracciones enable row level security;
alter table bingo.ganadores enable row level security;
alter table bingo.historial enable row level security;
alter table bingo.bitacora enable row level security;

-- ───────────── Ayudantes privados ─────────────

create or replace function bingo.huella(t text) returns text language sql immutable as
$$ select encode(sha256(convert_to(coalesce(t,''),'utf8')),'hex') $$;

create or replace function bingo.anotar(s uuid, t text) returns void language sql as
$$ insert into bingo.bitacora(sala_id,texto) values (s,t) $$;

create or replace function bingo.texto_limpio(t text, maximo int, campo text) returns text
language plpgsql immutable as $$
declare r text := btrim(regexp_replace(coalesce(t,''),'\s+',' ','g'));
begin
  if r = '' then raise exception 'Escribe %', campo; end if;
  return left(r, maximo);
end $$;

-- Avance de un cartón: se usa la variante de la figura que está más cerca.
-- La casilla central (12) es gratis y no cuenta.
create or replace function bingo.avance(p_nums int[], p_variantes jsonb, p_bolas int[],
  out hechas int, out total int) language sql stable as $$
  select q.h::int, q.t::int from (
    select v.ord,
      count(*) filter (where x.c <> 12) t,
      count(*) filter (where x.c <> 12 and p_nums[x.c+1] = any(p_bolas)) h
    from jsonb_array_elements(p_variantes) with ordinality v(val,ord)
    cross join lateral (select e::int c from jsonb_array_elements_text(v.val) e) x
    group by v.ord) q
  order by q.t - q.h, q.h desc, q.ord limit 1
$$;

create or replace function bingo.bolas(s uuid, r int) returns int[] language sql stable as
$$ select coalesce(array_agg(numero order by orden),'{}') from bingo.extracciones where sala_id=s and ronda=r $$;

-- gen_random_uuid() usa el generador criptográfico del servidor: el orden no se puede predecir.
create or replace function bingo.nuevo_carton(s uuid, r int, j uuid, e uuid) returns void
language plpgsql as $$
declare n int[]; col int[];
begin
  loop
    n := array_fill(0, array[25]);
    for c in 0..4 loop
      select array_agg(q.v) into col from (
        select v from generate_series(c*15+1, c*15+15) v order by gen_random_uuid() limit 5) q;
      for f in 0..4 loop n[f*5+c+1] := col[f+1]; end loop;
    end loop;
    n[13] := 0;
    exit when not exists (select 1 from bingo.cartones where sala_id=s and ronda=r and nums=n);
  end loop;
  insert into bingo.cartones(sala_id,ronda,jugador_id,equipo_id,nums) values (s,r,j,e,n);
end $$;

-- Registra como candidatos a todos los que completaron la figura con números reales.
create or replace function bingo.detectar(s uuid) returns int language plpgsql as $$
declare sa bingo.salas; tu bingo.turnos; b int[]; n int;
begin
  select * into sa from bingo.salas where id=s;
  select * into tu from bingo.turnos where sala_id=s and orden=sa.turno;
  b := bingo.bolas(s, sa.ronda);
  insert into bingo.ganadores(sala_id,turno_id,carton_id,nombre,avatar,integrantes,bolas)
  select s, tu.id, c.id, coalesce(j.nombre,e.nombre), coalesce(j.avatar,e.mascota),
    case when e.id is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object('nombre',m.nombre,'avatar',m.avatar) order by m.creado),'[]')
      from bingo.jugadores m where m.equipo_id=e.id) end,
    cardinality(b)
  from bingo.cartones c
  left join bingo.jugadores j on j.id=c.jugador_id
  left join bingo.equipos e on e.id=c.equipo_id
  cross join lateral bingo.avance(c.nums, tu.variantes, b) a
  where c.sala_id=s and c.ronda=sa.ronda and a.hechas=a.total
  on conflict (turno_id,carton_id) do nothing;
  select count(*) into n from bingo.ganadores where turno_id=tu.id and estado='pendiente';
  if n > 0 then
    update bingo.salas set fase='verificando' where id=s;
  end if;
  return n;
end $$;

-- Prepara el turno indicado y muestra la presentación del reto.
create or replace function bingo.presentar(s uuid, t int) returns void language plpgsql as $$
declare sa bingo.salas; tu bingo.turnos;
begin
  select * into sa from bingo.salas where id=s;
  select * into tu from bingo.turnos where sala_id=s and orden=t;
  if sa.ronda=0 or tu.modalidad='nueva' then
    update bingo.salas set ronda=ronda+1 where id=s returning * into sa;
    if sa.modo='equipos' then
      perform bingo.nuevo_carton(s, sa.ronda, null, e.id) from bingo.equipos e
      where e.sala_id=s and exists (select 1 from bingo.jugadores j where j.equipo_id=e.id);
    else
      perform bingo.nuevo_carton(s, sa.ronda, j.id, null) from bingo.jugadores j where j.sala_id=s;
    end if;
  end if;
  update bingo.jugadores set listo=false where sala_id=s;
  update bingo.salas set turno=t, fase='presentacion', inicia_en=null where id=s;
  perform bingo.anotar(s, format('Turno %s: %s (%s)', t, tu.nombre, tu.figura_nombre));
end $$;

create or replace function bingo.guardar_turnos(s uuid, desde int, lista jsonb) returns void
language plpgsql as $$
declare t jsonb; v jsonb; i int := desde;
begin
  if jsonb_typeof(lista) is distinct from 'array' then raise exception 'La lista de turnos no es válida'; end if;
  if jsonb_array_length(lista) > 20 then raise exception 'Máximo 20 turnos'; end if;
  if desde = 0 and jsonb_array_length(lista) = 0 then raise exception 'Agrega al menos un turno'; end if;
  delete from bingo.turnos where sala_id=s and orden > desde;
  for t in select * from jsonb_array_elements(lista) loop
    i := i + 1;
    if jsonb_typeof(t->'variantes') is distinct from 'array' then
      raise exception 'Elige la figura del turno %', i; end if;
    if jsonb_array_length(t->'variantes') not between 1 and 12 then
      raise exception 'Elige la figura del turno %', i; end if;
    for v in select * from jsonb_array_elements(t->'variantes') loop
      if jsonb_typeof(v) is distinct from 'array' then raise exception 'La figura del turno % no es válida', i; end if;
      if exists (select 1 from jsonb_array_elements_text(v) e where e !~ '^([0-9]|1[0-9]|2[0-4])$')
         or (select count(*) <> count(distinct e) from jsonb_array_elements_text(v) e)
         or not exists (select 1 from jsonb_array_elements_text(v) e where e <> '12') then
        raise exception 'La figura del turno % necesita al menos una casilla', i; end if;
    end loop;
    if coalesce((t->>'premio')::numeric,0) not between 0 and 100000 then
      raise exception 'Revisa el premio del turno %', i; end if;
    insert into bingo.turnos(sala_id,orden,nombre,premio,premio_texto,figura,figura_nombre,variantes,
      modalidad,max_ganadores,empate)
    values (s, i, coalesce(nullif(left(btrim(t->>'nombre'),40),''),'Turno '||i),
      round(coalesce((t->>'premio')::numeric,0),2), left(btrim(coalesce(t->>'premio_texto','')),60),
      left(coalesce(t->>'figura','propia'),30), left(coalesce(nullif(t->>'figura_nombre',''),'Figura propia'),40),
      t->'variantes', coalesce(t->>'modalidad','nueva'),
      least(greatest(coalesce((t->>'max_ganadores')::int,1),1),20), coalesce(t->>'empate','dividir'));
  end loop;
end $$;

create or replace function bingo.archivar(s uuid) returns void language sql as $$
  insert into bingo.historial(sala_id,resumen)
  select s, jsonb_build_object(
    'nombre', sa.nombre, 'modo', sa.modo, 'aporte', sa.aporte,
    'participantes', (select count(*) from bingo.jugadores where sala_id=s),
    'recaudado', sa.aporte * (select count(*) from bingo.jugadores where sala_id=s and pagado),
    'turnos', (select coalesce(jsonb_agg(jsonb_build_object(
        'nombre',t.nombre,'figura',t.figura_nombre,'premio',t.premio,'premio_texto',t.premio_texto,
        'ganadores',(select coalesce(jsonb_agg(jsonb_build_object('nombre',g.nombre,'avatar',g.avatar,
            'monto',g.monto,'bolas',g.bolas,'entregado',g.entregado)),'[]')
          from bingo.ganadores g where g.turno_id=t.id and g.estado='confirmado')) order by t.orden),'[]')
      from bingo.turnos t where t.sala_id=s and t.orden<=sa.turno),
    'rondas', (select coalesce(jsonb_agg(bingo.bolas(s,r) order by r),'[]') from generate_series(1,sa.ronda) r))
  from bingo.salas sa where sa.id=s
$$;

-- ───────────── Funciones públicas ─────────────

create or replace function public.bingo_crear(datos jsonb) returns jsonb
language plpgsql security definer set search_path = bingo, pg_temp as $$
declare s uuid; cod text; llave text := gen_random_uuid()::text; letras text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  loop
    select string_agg(substr(letras, 1 + get_byte(x.b, i) % 31, 1), '') into cod
      from (select uuid_send(gen_random_uuid()) b) x, generate_series(0,5) i;
    exit when not exists (select 1 from bingo.salas where codigo=cod);
  end loop;
  insert into bingo.salas(codigo,clave_admin,nombre,maximo,aporte,modo,tam_equipo)
  values (cod, bingo.huella(llave), bingo.texto_limpio(datos->>'nombre',40,'el nombre del bingo'),
    least(greatest(coalesce((datos->>'maximo')::int,15),1),100),
    least(greatest(coalesce((datos->>'aporte')::numeric,0),0),10000),
    coalesce(datos->>'modo','individual'), least(greatest(coalesce((datos->>'tam_equipo')::int,3),2),20))
  returning id into s;
  perform bingo.guardar_turnos(s, 0, datos->'turnos');
  perform bingo.anotar(s, 'Se creó la sala');
  return jsonb_build_object('codigo',cod,'clave',llave);
end $$;

create or replace function public.bingo_unirse(codigo text, nombre text, avatar text) returns jsonb
language plpgsql security definer set search_path = bingo, pg_temp as $$
#variable_conflict use_column
declare sa bingo.salas; llave text := gen_random_uuid()::text; n text; n_total int;
begin
  select * into sa from bingo.salas s where s.codigo=upper(btrim(bingo_unirse.codigo)) for update;
  if not found then raise exception 'No encontramos esa sala. Revisa el código'; end if;
  if sa.fase <> 'lobby' and (sa.fase='fin' or not sa.permitir_tarde or sa.modo='equipos') then
    raise exception 'La partida ya empezó y no recibe más jugadores'; end if;
  select count(*) into n_total from bingo.jugadores j where j.sala_id=sa.id;
  if n_total >= sa.maximo then raise exception 'La sala está llena'; end if;
  n := bingo.texto_limpio(bingo_unirse.nombre, 18, 'tu nombre');
  if exists (select 1 from bingo.jugadores j where j.sala_id=sa.id and lower(j.nombre)=lower(n)) then
    raise exception 'Ya hay alguien llamado %. Agrega tu apellido o un apodo', n; end if;
  if coalesce(bingo_unirse.avatar,'') !~ '^[a-z]{2,20}$' then raise exception 'Elige un animalito'; end if;
  insert into bingo.jugadores(sala_id,clave,nombre,avatar)
    values (sa.id, bingo.huella(llave), n, bingo_unirse.avatar);
  update bingo.salas s set version=s.version+1 where s.id=sa.id;
  perform bingo.anotar(sa.id, n||' entró a la sala');
  return jsonb_build_object('codigo',sa.codigo,'clave',llave);
end $$;

create or replace function public.bingo_jugador(codigo text, clave text, accion text, datos jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = bingo, pg_temp as $$
#variable_conflict use_column
declare sa bingo.salas; yo bingo.jugadores; ca bingo.cartones; tu bingo.turnos; a record; num int;
begin
  select * into sa from bingo.salas s where s.codigo=upper(bingo_jugador.codigo) for update;
  select * into yo from bingo.jugadores j where j.sala_id=sa.id and j.clave=bingo.huella(bingo_jugador.clave);
  if yo.id is null then raise exception 'Tu registro ya no está en esta sala'; end if;
  select * into ca from bingo.cartones c where c.sala_id=sa.id and c.ronda=sa.ronda
    and (c.jugador_id=yo.id or c.equipo_id=yo.equipo_id);

  case accion
  when 'avatar' then
    if sa.fase<>'lobby' then raise exception 'El animalito solo se cambia en la sala de espera'; end if;
    if coalesce(datos->>'avatar','') !~ '^[a-z]{2,20}$' then raise exception 'Elige un animalito'; end if;
    update bingo.jugadores j set avatar=datos->>'avatar' where j.id=yo.id;
  when 'equipo' then
    if sa.fase<>'lobby' or yo.equipo_id is null then raise exception 'El equipo solo se cambia en la sala de espera'; end if;
    if coalesce(datos->>'mascota','') !~ '^[a-z]{2,20}$' then raise exception 'Elige una mascota'; end if;
    update bingo.equipos e set nombre=bingo.texto_limpio(datos->>'nombre',20,'el nombre del equipo'),
      mascota=datos->>'mascota' where e.id=yo.equipo_id;
  when 'listo' then
    update bingo.jugadores j set listo=true where j.id=yo.id;
  when 'automatico' then
    -- Al pasar a manual se conserva lo que ya estaba marcado.
    if not (datos->>'valor')::boolean and ca.id is not null then
      update bingo.cartones c set marcas=array(select unnest(c.marcas) union
        select b from unnest(bingo.bolas(sa.id,sa.ronda)) b where b=any(c.nums)) where c.id=ca.id;
    end if;
    update bingo.jugadores j set automatico=(datos->>'valor')::boolean where j.id=yo.id;
  when 'marcar' then
    num := (datos->>'numero')::int;
    if ca.id is null or not num=any(ca.nums) then raise exception 'Ese número no está en tu cartón'; end if;
    if not num=any(bingo.bolas(sa.id,sa.ronda)) then raise exception 'El % todavía no ha salido', num; end if;
    update bingo.cartones c set marcas=case when num=any(c.marcas) then array_remove(c.marcas,num)
      else c.marcas||num end where c.id=ca.id;
  when 'bingo' then
    if ca.id is null or sa.fase not in ('jugando','pausa','verificando') then
      raise exception 'Ahora no se puede cantar bingo'; end if;
    select * into tu from bingo.turnos t where t.sala_id=sa.id and t.orden=sa.turno;
    select * into a from bingo.avance(ca.nums, tu.variantes, bingo.bolas(sa.id,sa.ronda));
    if a.hechas < a.total then
      return jsonb_build_object('ok',false,'faltan',a.total-a.hechas); end if;
    update bingo.ganadores g set cantado=clock_timestamp()
      where g.turno_id=tu.id and g.carton_id=ca.id and g.cantado is null and g.estado='pendiente';
    if found then perform bingo.anotar(sa.id, yo.nombre||' cantó ¡BINGO!'); end if;
  else raise exception 'Acción desconocida';
  end case;
  update bingo.salas s set version=s.version+1 where s.id=sa.id;
  return '{"ok":true}'::jsonb;
end $$;

create or replace function public.bingo_admin(codigo text, clave text, accion text, datos jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = bingo, pg_temp as $$
#variable_conflict use_column
declare
  sa bingo.salas; tu bingo.turnos; r jsonb := '{"ok":true}';
  permiso boolean := coalesce((datos->>'autorizar')::boolean,false);
  avisos text[] := '{}'; n int; m int; lugares int; pend int; num int;
  recaudado numeric; asignado numeric; txt text;
  animales text[] := array['Tigres','Dragones','Leones','Pandas','Zorros','Búhos','Koalas','Pingüinos','Lobos','Delfines','Unicornios','Osos'];
  imagenes text[] := array['tigre','dragon','leon','panda','zorro','buho','koala','pinguino','lobo','delfin','unicornio','oso'];
begin
  select * into sa from bingo.salas s where s.codigo=upper(bingo_admin.codigo) for update;
  if sa.id is null or sa.clave_admin <> bingo.huella(bingo_admin.clave) then
    raise exception 'Solo la coordinadora puede hacer esto'; end if;
  select * into tu from bingo.turnos t where t.sala_id=sa.id and t.orden=sa.turno;

  if sa.fase<>'lobby' and accion in ('config','quitar','equipos_auto','equipo_nuevo','equipo_editar','equipo_borrar','mover','iniciar') then
    raise exception 'Esto solo se cambia en la sala de espera'; end if;

  case accion
  -- Preparación
  when 'config' then
    select count(*) into n from bingo.jugadores j where j.sala_id=sa.id;
    if (datos->>'maximo')::int < n then raise exception 'Ya hay % personas en la sala', n; end if;
    update bingo.salas s set
      nombre=bingo.texto_limpio(datos->>'nombre',40,'el nombre del bingo'),
      maximo=least(greatest((datos->>'maximo')::int,1),100),
      aporte=least(greatest((datos->>'aporte')::numeric,0),10000),
      modo=datos->>'modo', tam_equipo=least(greatest((datos->>'tam_equipo')::int,2),20),
      reparto=datos->>'reparto', cuenta=least(greatest((datos->>'cuenta')::int,0),30),
      permitir_tarde=(datos->>'permitir_tarde')::boolean
    where s.id=sa.id;
  when 'turnos' then
    if sa.fase='fin' then raise exception 'La partida ya terminó'; end if;
    perform bingo.guardar_turnos(sa.id, sa.turno, datos->'turnos');
    perform bingo.anotar(sa.id, 'Se cambiaron los turnos y premios');
  when 'pago' then
    update bingo.jugadores j set pagado=(datos->>'valor')::boolean
      where j.id=(datos->>'jugador')::uuid and j.sala_id=sa.id returning j.nombre into txt;
    perform bingo.anotar(sa.id, coalesce(txt,'?')||case when (datos->>'valor')::boolean then ' pagó su aporte' else ' quedó pendiente de pago' end);
  when 'pago_todos' then
    update bingo.jugadores j set pagado=true where j.sala_id=sa.id;
    perform bingo.anotar(sa.id, 'Se marcó el aporte de todos como pagado');
  when 'quitar' then
    delete from bingo.jugadores j where j.id=(datos->>'jugador')::uuid and j.sala_id=sa.id returning j.nombre into txt;
    perform bingo.anotar(sa.id, 'Se quitó a '||coalesce(txt,'?'));
  when 'reingreso' then
    txt := gen_random_uuid()::text;
    update bingo.jugadores j set clave=bingo.huella(txt) where j.id=(datos->>'jugador')::uuid and j.sala_id=sa.id;
    if not found then raise exception 'No encontramos a esa persona'; end if;
    r := jsonb_build_object('clave',txt);

  -- Equipos
  when 'equipos_auto' then
    n := least(greatest((datos->>'tam')::int,2),20);
    select count(*) into m from bingo.jugadores j where j.sala_id=sa.id;
    if m < 2 then raise exception 'Hacen falta al menos 2 personas para formar equipos'; end if;
    delete from bingo.equipos e where e.sala_id=sa.id;
    m := greatest(ceil(m::numeric/n)::int, 2);
    insert into bingo.equipos(sala_id,nombre,mascota,orden)
      select sa.id, animales[1+(i-1)%12]||case when i>12 then ' '||i else '' end, imagenes[1+(i-1)%12], i from generate_series(1,m) i;
    update bingo.jugadores j set equipo_id=e.id
      from (select x.id, 1+(row_number() over (order by gen_random_uuid())-1)%m ord from bingo.jugadores x where x.sala_id=sa.id) q
      join bingo.equipos e on e.sala_id=sa.id and e.orden=q.ord where j.id=q.id;
    update bingo.salas s set modo='equipos', tam_equipo=n where s.id=sa.id;
    perform bingo.anotar(sa.id, format('Se formaron %s equipos al azar', m));
  when 'equipo_nuevo' then
    select coalesce(max(e.orden),0)+1 into n from bingo.equipos e where e.sala_id=sa.id;
    if n>50 then raise exception 'Demasiados equipos'; end if;
    insert into bingo.equipos(sala_id,nombre,mascota,orden) values
      (sa.id, animales[1+(n-1)%12]||case when n>12 then ' '||n else '' end, imagenes[1+(n-1)%12], n);
  when 'equipo_editar' then
    if coalesce(datos->>'mascota','') !~ '^[a-z]{2,20}$' then raise exception 'Elige una mascota'; end if;
    update bingo.equipos e set nombre=bingo.texto_limpio(datos->>'nombre',20,'el nombre del equipo'), mascota=datos->>'mascota'
      where e.id=(datos->>'equipo')::uuid and e.sala_id=sa.id;
  when 'equipo_borrar' then
    delete from bingo.equipos e where e.id=(datos->>'equipo')::uuid and e.sala_id=sa.id;
  when 'mover' then
    update bingo.jugadores j set equipo_id=(select e.id from bingo.equipos e
        where e.id=nullif(datos->>'equipo','')::uuid and e.sala_id=sa.id)
      where j.id=(datos->>'jugador')::uuid and j.sala_id=sa.id;

  -- Partida
  when 'iniciar' then
    select count(*), count(*) filter (where not j.pagado), count(*) filter (where j.pagado)*sa.aporte
      into n, m, recaudado from bingo.jugadores j where j.sala_id=sa.id;
    if n=0 then raise exception 'Todavía no hay nadie en la sala'; end if;
    if sa.modo='equipos' then
      if exists (select 1 from bingo.jugadores j where j.sala_id=sa.id and j.equipo_id is null) then
        raise exception 'Hay personas sin equipo. Forma los equipos primero'; end if;
      if (select count(distinct j.equipo_id) from bingo.jugadores j where j.sala_id=sa.id)<2 then
        raise exception 'Hacen falta al menos 2 equipos'; end if;
      if (select count(distinct q.c) from (select count(*) c from bingo.jugadores j where j.sala_id=sa.id group by j.equipo_id) q)>1 then
        avisos := array_append(avisos,'Los equipos no tienen la misma cantidad de integrantes.'); end if;
    end if;
    select sum(t.premio) into asignado from bingo.turnos t where t.sala_id=sa.id;
    if sa.aporte>0 and m>0 then avisos := array_append(avisos,format('Falta el aporte de %s persona(s).',m)); end if;
    if asignado>recaudado then
      avisos := array_append(avisos,format('Los premios suman $%s y solo hay $%s recaudados.',asignado,recaudado)); end if;
    if cardinality(avisos)>0 and not permiso then
      raise exception 'CONFIRMAR|%', array_to_string(avisos,' '); end if;
    perform bingo.anotar(sa.id, 'Comenzó la partida');
    perform bingo.presentar(sa.id, 1);
  when 'comenzar' then
    if sa.fase<>'presentacion' then raise exception 'El turno ya comenzó'; end if;
    update bingo.salas s set fase='jugando', inicia_en=now()+make_interval(secs=>sa.cuenta) where s.id=sa.id;
    -- Con números acumulados alguien puede tener ya la nueva figura.
    perform bingo.detectar(sa.id);
  when 'extraer' then
    if sa.fase<>'jugando' then raise exception 'El juego no está en marcha'; end if;
    if sa.inicia_en>now() then raise exception 'Espera a que termine la cuenta regresiva'; end if;
    select count(*) into n from bingo.extracciones x where x.sala_id=sa.id and x.ronda=sa.ronda;
    -- Evita que un doble toque o dos paneles abiertos saquen dos bolas.
    if n is distinct from (datos->>'esperado')::int then return '{"ok":true,"repetido":true}'::jsonb; end if;
    select v into num from generate_series(1,75) v
      where not exists (select 1 from bingo.extracciones x where x.sala_id=sa.id and x.ronda=sa.ronda and x.numero=v)
      order by gen_random_uuid() limit 1;
    if num is null then raise exception 'Ya salieron las 75 bolas'; end if;
    insert into bingo.extracciones(sala_id,ronda,orden,numero) values (sa.id,sa.ronda,n+1,num);
    perform bingo.detectar(sa.id);
    r := jsonb_build_object('ok',true,'numero',num);
  when 'pausar' then
    if sa.fase='jugando' then update bingo.salas s set fase='pausa' where s.id=sa.id; end if;
  when 'reanudar' then
    if sa.fase='pausa' then update bingo.salas s set fase='jugando' where s.id=sa.id; end if;
  when 'confirmar' then
    if sa.fase<>'verificando' then raise exception 'No hay ningún bingo por confirmar'; end if;
    select count(*) filter (where g.estado='confirmado'), count(*) filter (where g.estado='pendiente'),
      count(*) filter (where g.estado='pendiente' and g.cantado is not null)
      into n, pend, m from bingo.ganadores g where g.turno_id=tu.id;
    lugares := tu.max_ganadores-n;
    if pend<=lugares or tu.empate='dividir' then
      update bingo.ganadores g set estado='confirmado' where g.turno_id=tu.id and g.estado='pendiente';
    elsif tu.empate='primero' then
      if m<lugares and not permiso then
        raise exception 'CONFIRMAR|Hay empate y gana quien cante primero, pero aún no han presionado ¡BINGO!. Si continúas, el premio se divide entre los empatados.'; end if;
      if m>=lugares then
        update bingo.ganadores g set estado='confirmado' where g.id in (select x.id from bingo.ganadores x
          where x.turno_id=tu.id and x.estado='pendiente' and x.cantado is not null order by x.cantado limit lugares);
        update bingo.ganadores g set estado='descartado' where g.turno_id=tu.id and g.estado='pendiente';
      else
        update bingo.ganadores g set estado='confirmado' where g.turno_id=tu.id and g.estado='pendiente';
      end if;
    else
      update bingo.ganadores g set bola_desempate=q.v from (
        select a.id, b.v from (select x.id, row_number() over () k from bingo.ganadores x where x.turno_id=tu.id and x.estado='pendiente') a
        join (select z.v, row_number() over () k from (select v from generate_series(1,75) v order by gen_random_uuid()) z) b on a.k=b.k) q
        where g.id=q.id;
      update bingo.ganadores g set estado='confirmado' where g.id in (select x.id from bingo.ganadores x
        where x.turno_id=tu.id and x.estado='pendiente' order by x.bola_desempate desc limit lugares);
      update bingo.ganadores g set estado='descartado' where g.turno_id=tu.id and g.estado='pendiente';
    end if;
    select count(*) into n from bingo.ganadores g where g.turno_id=tu.id and g.estado='confirmado';
    if n>=tu.max_ganadores or not exists (select 1 from bingo.cartones c where c.sala_id=sa.id and c.ronda=sa.ronda
        and not exists (select 1 from bingo.ganadores g where g.turno_id=tu.id and g.carton_id=c.id)) then
      update bingo.ganadores g set monto=trunc(tu.premio/n,2) where g.turno_id=tu.id and g.estado='confirmado';
      update bingo.turnos t set terminado=true where t.id=tu.id;
      update bingo.salas s set fase='ganador' where s.id=sa.id;
      perform bingo.anotar(sa.id, format('Turno %s ganado por %s', sa.turno,
        (select string_agg(g.nombre,', ' order by g.creado) from bingo.ganadores g where g.turno_id=tu.id and g.estado='confirmado')));
    else
      update bingo.salas s set fase='jugando' where s.id=sa.id;
    end if;
  when 'siguiente' then
    if sa.turno is distinct from (datos->>'turno')::int then return '{"ok":true,"repetido":true}'::jsonb; end if;
    if sa.fase not in ('ganador','presentacion','jugando','pausa') then raise exception 'Primero confirma al ganador'; end if;
    if sa.fase<>'ganador' and not permiso then raise exception 'CONFIRMAR|Este turno todavía no tiene ganador. ¿Quieres saltarlo?'; end if;
    if exists (select 1 from bingo.turnos t where t.sala_id=sa.id and t.orden=sa.turno+1) then
      perform bingo.presentar(sa.id, sa.turno+1);
    else
      update bingo.salas s set fase='fin' where s.id=sa.id;
      perform bingo.anotar(sa.id,'Terminó la partida');
    end if;
  when 'finalizar' then
    if sa.fase in ('lobby','fin') then raise exception 'No hay una partida en marcha'; end if;
    if not permiso then raise exception 'CONFIRMAR|Se terminará la partida para todos. Los turnos que faltan no se jugarán.'; end if;
    update bingo.salas s set fase='fin' where s.id=sa.id;
    perform bingo.anotar(sa.id,'La coordinadora finalizó la partida');
  when 'entregado' then
    update bingo.ganadores g set entregado=(datos->>'valor')::boolean where g.id=(datos->>'ganador')::uuid and g.sala_id=sa.id;
  when 'reiniciar' then
    if sa.fase<>'fin' then raise exception 'Termina primero la partida actual'; end if;
    perform bingo.archivar(sa.id);
    delete from bingo.ganadores g where g.sala_id=sa.id;
    delete from bingo.cartones c where c.sala_id=sa.id;
    delete from bingo.extracciones x where x.sala_id=sa.id;
    update bingo.turnos t set terminado=false where t.sala_id=sa.id;
    update bingo.jugadores j set pagado=false, listo=false where j.sala_id=sa.id;
    update bingo.salas s set fase='lobby', turno=0, ronda=0, inicia_en=null where s.id=sa.id;
    perform bingo.anotar(sa.id,'Se preparó una nueva partida');
  else raise exception 'Acción desconocida';
  end case;
  update bingo.salas s set version=s.version+1 where s.id=sa.id;
  return r;
end $$;

-- Lo que cada pantalla necesita saber. Si nada cambió desde "firma", responde solo {igual:true}.
create or replace function public.bingo_estado(codigo text, clave text default '', firma text default '')
returns jsonb language plpgsql security definer set search_path = bingo, pg_temp as $$
#variable_conflict use_column
declare sa bingo.salas; yo bingo.jugadores; tu bingo.turnos; es_admin boolean; b int[]; f text; ca bingo.cartones; r jsonb;
begin
  select * into sa from bingo.salas s where s.codigo=upper(btrim(bingo_estado.codigo));
  if sa.id is null then raise exception 'No encontramos esa sala. Revisa el código'; end if;
  es_admin := sa.clave_admin=bingo.huella(bingo_estado.clave);
  if not es_admin then
    select * into yo from bingo.jugadores j where j.sala_id=sa.id and j.clave=bingo.huella(bingo_estado.clave);
    if yo.id is null then  -- visitante con el enlace: solo ve la portada
      return jsonb_build_object('visitante',true,'sala',jsonb_build_object('codigo',sa.codigo,'nombre',sa.nombre,
        'aporte',sa.aporte,'maximo',sa.maximo,'fase',sa.fase,
        'abierta', sa.fase='lobby' or (sa.fase<>'fin' and sa.permitir_tarde and sa.modo='individual')),
        'cantidad',(select count(*) from bingo.jugadores j where j.sala_id=sa.id));
    end if;
    if yo.visto < now()-interval '4 seconds' then
      update bingo.jugadores j set visto=now() where j.id=yo.id; end if;
  end if;
  f := sa.version||'-'||(select left(md5(coalesce(string_agg(j.id::text,'' order by j.id),'')),10)
    from bingo.jugadores j where j.sala_id=sa.id and j.visto>now()-interval '12 seconds');
  if f=bingo_estado.firma then return '{"igual":true}'::jsonb; end if;

  select * into tu from bingo.turnos t where t.sala_id=sa.id and t.orden=sa.turno;
  b := bingo.bolas(sa.id, sa.ronda);
  if yo.id is not null then
    select * into ca from bingo.cartones c where c.sala_id=sa.id and c.ronda=sa.ronda
      and (c.jugador_id=yo.id or c.equipo_id=yo.equipo_id);
  end if;

  r := jsonb_build_object('firma',f,'ahora',now(),'admin',es_admin,'bolas',to_jsonb(b),
    'sala', to_jsonb(sa)-'id'-'clave_admin'-'version'-'creada',
    'yo', case when yo.id is null then null else to_jsonb(yo)-'clave'-'sala_id'-'visto'-'creado' end,
    'carton', case when ca.id is null then null else jsonb_build_object('id',ca.id,'nums',ca.nums,'marcas',ca.marcas) end,
    'jugadores',(select coalesce(jsonb_agg(jsonb_build_object('id',j.id,'nombre',j.nombre,'avatar',j.avatar,'listo',j.listo,
        'equipo_id',j.equipo_id,'conectado',j.visto>now()-interval '12 seconds')
        ||case when es_admin then jsonb_build_object('pagado',j.pagado) else '{}'::jsonb end order by j.creado),'[]')
      from bingo.jugadores j where j.sala_id=sa.id),
    'equipos',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'nombre',e.nombre,'mascota',e.mascota) order by e.orden),'[]')
      from bingo.equipos e where e.sala_id=sa.id),
    'turnos',(select coalesce(jsonb_agg(to_jsonb(t)-'sala_id' order by t.orden),'[]') from bingo.turnos t where t.sala_id=sa.id),
    'ranking', case when tu.id is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'nombre',coalesce(j.nombre,e.nombre),'avatar',coalesce(j.avatar,e.mascota),
          'hechas',a.hechas,'total',a.total) order by a.total-a.hechas, lower(coalesce(j.nombre,e.nombre))),'[]')
      from bingo.cartones c left join bingo.jugadores j on j.id=c.jugador_id left join bingo.equipos e on e.id=c.equipo_id
      cross join lateral bingo.avance(c.nums,tu.variantes,b) a where c.sala_id=sa.id and c.ronda=sa.ronda) end,
    'ganadores',(select coalesce(jsonb_agg((to_jsonb(g)-'sala_id'-'creado')
        ||jsonb_build_object('orden',t.orden,'nums',c.nums) order by t.orden,g.creado),'[]')
      from bingo.ganadores g join bingo.turnos t on t.id=g.turno_id join bingo.cartones c on c.id=g.carton_id where g.sala_id=sa.id));
  if es_admin then
    r := r||jsonb_build_object(
      'historial',(select coalesce(jsonb_agg(h.resumen||jsonb_build_object('fecha',h.fecha) order by h.fecha desc),'[]')
        from bingo.historial h where h.sala_id=sa.id),
      'bitacora',(select coalesce(jsonb_agg(jsonb_build_object('momento',q.momento,'texto',q.texto) order by q.id desc),'[]')
        from (select * from bingo.bitacora x where x.sala_id=sa.id order by x.id desc limit 40) q));
  end if;
  return r;
end $$;

-- Permisos: el público solo puede ejecutar las 5 funciones de arriba.
do $$ begin
  revoke all on schema bingo from public;
  revoke all on all tables in schema bingo from public;
  revoke execute on all functions in schema bingo from public;
  if exists (select 1 from pg_roles where rolname='anon') then
    grant execute on function public.bingo_crear(jsonb), public.bingo_unirse(text,text,text),
      public.bingo_jugador(text,text,text,jsonb), public.bingo_admin(text,text,text,jsonb),
      public.bingo_estado(text,text,text) to anon, authenticated;
  end if;
end $$;
