// Biblioteca Inadaptados: front sin build. Habla con la API solo como dice docs/contrato-api.md.
'use strict';

const POR_PAGINA = 10;
const contenido = document.getElementById('contenido');
const navegacion = document.getElementById('navegacion');
const dialogo = document.getElementById('dialogo');

// ---------- Utilidades de DOM ----------

// Crea un elemento. Los textos van como nodos de texto: nunca se interpreta HTML de la API.
function h(etiqueta, atributos, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos || {})) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (clave.startsWith('on')) el.addEventListener(clave.slice(2), valor);
    else el.setAttribute(clave, valor === true ? '' : valor);
  }
  for (const hijo of hijos.flat()) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : String(hijo));
  }
  return el;
}

const ICONOS = {
  libro: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  libroAlerta: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M12 7v4M12 13.5v.5"/>',
  buscarNada: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/><path d="M8.5 8.5l5 5M13.5 8.5l-5 5"/>',
  listaNada: '<path d="M3 7h18M3 12h18M3 17h10"/><path d="M17 15l4 4M21 15l-4 4"/>',
  alerta: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  palomita: '<path d="M20 6L9 17l-5-5"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  anterior: '<path d="M15 18l-6-6 6-6"/>',
  siguiente: '<path d="M9 18l6-6-6-6"/>',
  volver: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
};

function icono(nombre, tam = 18, grosor = 2.2, color = 'currentColor') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const atributos = {
    width: tam, height: tam, viewBox: '0 0 24 24', fill: 'none', stroke: color, 'stroke-width': grosor,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  };
  for (const [clave, valor] of Object.entries(atributos)) svg.setAttribute(clave, valor);
  svg.innerHTML = ICONOS[nombre];  // marcado fijo de este archivo, no datos de la API
  return svg;
}

const AZUL = '#26336c';

function aviso(tipo, ...partes) {
  const iconos = { error: icono('alerta', 20, 2), info: icono('reloj', 20, 2, AZUL), ok: icono('palomita', 20, 2.4) };
  return h('div', { class: `aviso aviso--${tipo}`, role: tipo === 'ok' ? 'status' : 'alert' },
    iconos[tipo], h('span', {}, ...partes));
}

function vacio({ nombreIcono, titulo, texto, boton, nivel = 'h2', solido = false, rol = 'status', antes }) {
  return h('div', { class: solido ? 'vacio vacio--solido' : 'vacio', role: rol },
    antes,
    nombreIcono && icono(nombreIcono, 40, 1.6, AZUL),
    h(nivel, {}, titulo),
    h('p', {}, texto),
    boton);
}

// Un campo con etiqueta y su lugar para el error.
function campo(id, etiqueta, control, extra) {
  const nodo = h('div', { class: 'campo' },
    extra ? h('div', { class: 'etiqueta-fila' }, h('label', { class: 'etiqueta', for: id }, etiqueta), extra)
          : h('label', { class: 'etiqueta', for: id }, etiqueta),
    control);
  let error = null;
  return {
    nodo,
    ponerError(mensaje) {
      if (error) error.remove();
      error = null;
      control.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
      if (!mensaje) { control.removeAttribute('aria-describedby'); return; }
      error = h('span', { class: 'error-campo', id: `error-${id}` }, icono('alerta', 16), mensaje);
      control.setAttribute('aria-describedby', error.id);
      nodo.append(error);
    },
  };
}

// ---------- Sesión y llamadas a la API ----------

const sesion = {
  get token() { return sessionStorage.getItem('token'); },
  get correo() { return sessionStorage.getItem('correo'); },
  abrir(token, correo) { sessionStorage.setItem('token', token); sessionStorage.setItem('correo', correo); },
  cerrar() { sessionStorage.removeItem('token'); sessionStorage.removeItem('correo'); },
};
let avisoSesionVencida = false;

// Se lanza cuando una ruta con token responde 401: ya se mandó a la persona a iniciar sesión.
class SesionVencida extends Error {}
window.addEventListener('unhandledrejection', (evento) => {
  if (evento.reason instanceof SesionVencida) evento.preventDefault();
});

// Devuelve { estado, datos, detalle }. estado 0 = no hubo conexión.
async function api(metodo, ruta, { json, formulario, conToken = false } = {}) {
  const opciones = { method: metodo, headers: {} };
  if (json !== undefined) {
    opciones.headers['Content-Type'] = 'application/json';
    opciones.body = JSON.stringify(json);
  }
  if (formulario) opciones.body = new URLSearchParams(formulario);  // application/x-www-form-urlencoded
  if (conToken && sesion.token) opciones.headers.Authorization = `Bearer ${sesion.token}`;

  let respuesta;
  try {
    respuesta = await fetch(ruta, opciones);
  } catch {
    return { estado: 0, datos: null, detalle: 'No se pudo conectar con la API. Revisa que el servidor esté encendido.' };
  }
  let datos = null;
  if (respuesta.status !== 204) {
    try { datos = await respuesta.json(); } catch { datos = null; }
  }
  if (conToken && respuesta.status === 401) {
    sesion.cerrar();
    avisoSesionVencida = true;
    if (dialogo.open) dialogo.close();
    if (location.hash === '#/login') mostrar(); else location.hash = '#/login';
    throw new SesionVencida();
  }
  return { estado: respuesta.status, datos, detalle: datos ? datos.detail : undefined };
}

function textoError(r) {
  if (typeof r.detalle === 'string') return r.detalle;
  if (Array.isArray(r.detalle)) return r.detalle.map((e) => e.msg).join(' · ');
  return `Error ${r.estado}`;
}

class ErrorApi extends Error {
  constructor(r) { super(textoError(r)); this.r = r; }
}

// Autores y editoriales: se piden una vez y se guardan.
let catalogos = null;
async function cargarCatalogos() {
  if (catalogos) return catalogos;
  const [autores, editoriales] = await Promise.all([api('GET', '/autores'), api('GET', '/editoriales')]);
  if (autores.estado !== 200) throw new ErrorApi(autores);
  if (editoriales.estado !== 200) throw new ErrorApi(editoriales);
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');
  catalogos = {
    autores: new Map(autores.datos.map((a) => [a.id, a.nombre])),
    editoriales: new Map(editoriales.datos.map((e) => [e.id, e.nombre])),
    listaAutores: autores.datos.slice().sort(porNombre),
    listaEditoriales: editoriales.datos.slice().sort(porNombre),
  };
  return catalogos;
}
const nombreDe = (mapa, id) => mapa.get(id) ?? `N.º ${id}`;

async function pedirLibros(pagina, autorId) {
  const consulta = new URLSearchParams({ skip: pagina * POR_PAGINA, limit: POR_PAGINA });
  if (autorId) consulta.set('autor_id', autorId);
  const r = await api('GET', `/libros?${consulta}`);
  if (r.estado !== 200) throw new ErrorApi(r);
  return r.datos;
}

// Mensajes de 422 (Pydantic los manda en inglés) en palabras de persona; lo demás va tal cual.
function traducir422(campo, error) {
  const elige = { autor_id: 'Elige un autor de la lista.', editorial_id: 'Elige una editorial de la lista.' };
  switch (campo) {
    case 'nombre':
      if (error.type === 'missing' || error.type === 'string_too_short') return 'Escribe el nombre del libro.';
      if (error.type === 'string_too_long') return 'El nombre puede tener hasta 200 caracteres.';
      if (error.type === 'value_error') return error.msg.replace(/^Value error, /, '') + '.';
      return error.msg;
    case 'autor_id':
    case 'editorial_id':
      if (['missing', 'int_type', 'int_parsing', 'greater_than_equal'].includes(error.type)) return elige[campo];
      return error.msg;
    case 'username': return error.type === 'missing' ? 'Escribe tu correo.' : error.msg;
    case 'password': return error.type === 'missing' ? 'Escribe tu contraseña.' : error.msg;
    default: return error.msg;
  }
}

// Reparte los errores de un 422 entre los campos conocidos; lo que no es de un campo queda en "general".
function erroresPorCampo(r, campos) {
  const porCampo = {};
  const general = [];
  for (const error of Array.isArray(r.detalle) ? r.detalle : []) {
    const nombre = error.loc && error.loc[error.loc.length - 1];
    if (campos.includes(nombre)) porCampo[nombre] ??= traducir422(nombre, error);
    else general.push(error.msg);
  }
  return { porCampo, general };
}

// ---------- Piezas compartidas ----------

function paginador(etiqueta, pagina, cantidad, cargando, irA) {
  const texto = !cargando && cantidad
    ? `Página ${pagina + 1} · libros ${pagina * POR_PAGINA + 1}–${pagina * POR_PAGINA + cantidad}`
    : `Página ${pagina + 1}`;
  return h('nav', { class: 'paginacion', 'aria-label': etiqueta },
    h('button', { type: 'button', class: 'boton-pagina', disabled: cargando || pagina === 0, onclick: () => irA(pagina - 1) },
      icono('anterior'), 'Anterior'),
    h('span', { class: 'paginacion__texto', 'aria-live': 'polite' }, texto),
    // la API no da el total: si llegan menos de 10, no hay más páginas
    h('button', { type: 'button', class: 'boton-pagina', disabled: cargando || cantidad < POR_PAGINA, onclick: () => irA(pagina + 1) },
      'Siguiente', icono('siguiente')));
}

const barra = (ancho, alto, fuerte = false) =>
  h('div', { class: fuerte ? 'barra barra--fuerte' : 'barra', style: `width: ${ancho}; height: ${alto}px` });

// ---------- Navegación ----------

let turno = 0;  // cada carga lleva su turno; una respuesta vieja no pinta encima de una vista nueva
const vigente = (t) => t === turno;

function pintarNavegacion(ruta) {
  const enCatalogo = ruta === '/' || ruta.startsWith('/libro/');
  const elementos = [h('a', { class: 'nav-enlace', href: '#/', 'aria-current': enCatalogo ? 'page' : null }, 'Catálogo')];
  if (sesion.token) {
    elementos.push(
      h('a', { class: 'nav-enlace', href: '#/panel', 'aria-current': ruta === '/panel' ? 'page' : null }, 'Panel'),
      h('span', { class: 'nav-correo' }, sesion.correo || ''),
      h('button', { type: 'button', class: 'boton-contorno-claro', onclick: cerrarSesion }, 'Cerrar sesión'));
  } else {
    elementos.push(h('a', { class: 'boton-celeste', href: '#/login' }, 'Iniciar sesión'));
  }
  navegacion.replaceChildren(...elementos);
}

function cerrarSesion() {
  sesion.cerrar();
  estadoPanel.pagina = 0;
  estadoPanel.ok = '';
  if (location.hash === '#/' || location.hash === '') mostrar(); else location.hash = '#/';
}

function mostrar() {
  turno++;
  const ruta = location.hash.replace(/^#/, '') || '/';
  if (ruta !== '/login') avisoSesionVencida = false;
  if (dialogo.open) dialogo.close();
  pintarNavegacion(ruta);
  const libro = ruta.match(/^\/libro\/(.+)$/);
  if (ruta === '/') vistaCatalogo();
  else if (libro) vistaDetalle(decodeURIComponent(libro[1]));
  else if (ruta === '/login') vistaLogin();
  else if (ruta === '/panel') { if (sesion.token) vistaPanel(); else { location.hash = '#/login'; return; } }
  else { location.hash = '#/'; return; }
  window.scrollTo(0, 0);
}

// ---------- Catálogo ----------

const estadoCatalogo = { autorId: '', pagina: 0 };

async function vistaCatalogo() {
  const t = ++turno;
  const { autorId, pagina } = estadoCatalogo;
  const irA = (nueva) => { estadoCatalogo.pagina = nueva; vistaCatalogo(); };

  const filtro = h('select', {
    id: 'filtro-autor', class: 'lista',
    onchange: (e) => { estadoCatalogo.autorId = e.target.value; estadoCatalogo.pagina = 0; vistaCatalogo(); },
  }, h('option', { value: '' }, 'Todos los autores'));
  const cuerpo = h('div', { class: 'zona' },
    h('div', { class: 'cargando' },
      h('p', { class: 'cargando__texto', 'aria-live': 'polite' }, h('span', { class: 'cargando__punto' }), 'Cargando libros…'),
      h('div', { class: 'rejilla', 'aria-hidden': 'true' },
        Array.from({ length: 6 }, () => h('div', { class: 'esqueleto' },
          barra('70%', 18, true), barra('45%', 14), barra('55%', 12))))),
    paginador('Paginación del catálogo', pagina, 0, true, irA));

  contenido.replaceChildren(h('section', { class: 'seccion', 'aria-labelledby': 't-catalogo' },
    h('div', { class: 'cabecera' },
      h('div', { class: 'cabecera__texto' },
        h('h1', { class: 'titulo', id: 't-catalogo' }, 'Catálogo'),
        h('p', { class: 'suave' }, 'Consulta los libros de la biblioteca. No necesitas cuenta.')),
      h('div', { class: 'campo campo--filtro' },
        h('label', { class: 'etiqueta', for: 'filtro-autor' }, 'Filtrar por autor'), filtro)),
    cuerpo));

  try {
    const [cat, libros] = await Promise.all([cargarCatalogos(), pedirLibros(pagina, autorId)]);
    if (!vigente(t)) return;
    filtro.append(...cat.listaAutores.map((a) => h('option', { value: a.id }, a.nombre)));
    filtro.value = autorId;

    if (libros.length === 0 && pagina === 0 && !autorId) {
      cuerpo.replaceChildren(vacio({ nombreIcono: 'libro', titulo: 'Todavía no hay libros en el catálogo',
        texto: 'Cuando la bibliotecaria dé de alta libros, aparecerán aquí.' }));
    } else if (libros.length === 0 && pagina === 0) {
      cuerpo.replaceChildren(vacio({
        nombreIcono: 'buscarNada', titulo: `${nombreDe(cat.autores, Number(autorId))} no tiene libros en el catálogo`,
        texto: 'Prueba con otro autor o quita el filtro para ver todo.',
        boton: h('button', { type: 'button', class: 'boton boton--chico',
          onclick: () => { estadoCatalogo.autorId = ''; estadoCatalogo.pagina = 0; vistaCatalogo(); } }, 'Ver todos los autores'),
      }));
    } else if (libros.length === 0) {
      cuerpo.replaceChildren(
        vacio({ nombreIcono: 'listaNada', titulo: 'No hay más libros en esta página',
          texto: 'Ya viste todo el catálogo: la página anterior era la última.',
          boton: h('button', { type: 'button', class: 'boton boton--chico', onclick: () => irA(pagina - 1) },
            `Volver a la página ${pagina}`) }),
        paginador('Paginación del catálogo', pagina, 0, false, irA));
    } else {
      cuerpo.replaceChildren(
        h('ul', { class: 'rejilla' }, libros.map((l) => h('li', {},
          h('a', { class: 'tarjeta', href: `#/libro/${l.id}` },
            h('span', { class: 'tarjeta__nombre' }, l.nombre),
            h('span', { class: 'tarjeta__autor' }, nombreDe(cat.autores, l.autor_id)),
            h('span', { class: 'tarjeta__editorial' }, nombreDe(cat.editoriales, l.editorial_id)))))),
        paginador('Paginación del catálogo', pagina, libros.length, false, irA));
    }
  } catch (error) {
    if (!(error instanceof ErrorApi) || !vigente(t)) throw error;
    cuerpo.replaceChildren(aviso('error', h('strong', {}, 'No se pudo cargar el catálogo.'), ' ', error.message));
  }
}

// ---------- Detalle ----------

async function vistaDetalle(id) {
  const t = ++turno;
  const cuerpo = h('div', { class: 'zona' },
    h('div', { class: 'ficha ficha--cargando', 'aria-live': 'polite' },
      h('span', { class: 'pequeno-mono' }, 'Cargando libro…'),
      barra('60%', 34, true), barra('40%', 16), barra('50%', 16)));
  contenido.replaceChildren(h('section', { class: 'seccion seccion--angosta' },
    h('a', { class: 'boton-texto', href: '#/' }, icono('volver'), 'Volver al catálogo'),
    cuerpo));

  try {
    const [cat, r] = await Promise.all([cargarCatalogos(), api('GET', `/libros/${encodeURIComponent(id)}`)]);
    if (!vigente(t)) return;
    if (r.estado === 404) {
      cuerpo.replaceChildren(vacio({
        solido: true, rol: 'alert', nivel: 'h1',
        antes: h('span', { class: 'pequeno-mono' }, `Error 404 · ${textoError(r)}`),
        titulo: 'Este libro no existe',
        texto: 'Puede que lo hayan dado de baja o que el enlace esté mal escrito.',
        boton: h('a', { class: 'boton boton--chico', href: '#/' }, 'Ir al catálogo'),
      }));
      return;
    }
    if (r.estado !== 200) throw new ErrorApi(r);
    const libro = r.datos;
    const dato = (titulo, valor) => h('div', { class: 'ficha__dato' }, h('dt', {}, titulo), h('dd', {}, valor));
    cuerpo.replaceChildren(h('article', { class: 'ficha', 'aria-labelledby': 't-libro' },
      h('div', { class: 'ficha__cabeza' },
        h('span', { class: 'pequeno-mono' }, `Libro N.º ${libro.id}`),
        h('h1', { class: 'ficha__titulo', id: 't-libro' }, libro.nombre),
        h('div', { class: 'ficha__raya' })),
      h('dl', { class: 'ficha__datos' },
        dato('Autor', nombreDe(cat.autores, libro.autor_id)),
        dato('Editorial', nombreDe(cat.editoriales, libro.editorial_id)))));
  } catch (error) {
    if (!(error instanceof ErrorApi) || !vigente(t)) throw error;
    cuerpo.replaceChildren(aviso('error', h('strong', {}, 'No se pudo cargar el libro.'), ' ', error.message));
  }
}

// ---------- Iniciar sesión ----------

function vistaLogin() {
  if (sesion.token) { location.hash = '#/panel'; return; }

  const correo = h('input', { id: 'correo', class: 'entrada entrada--mono', type: 'text', inputmode: 'email',
    autocomplete: 'email', placeholder: 'nombre@biblioteca.mx' });
  const contrasena = h('input', { id: 'contrasena', class: 'entrada entrada--mono', type: 'password',
    autocomplete: 'current-password' });
  const campoCorreo = campo('correo', 'Correo', correo);
  const campoContrasena = campo('contrasena', 'Contraseña', contrasena);
  const zonaAviso = h('div', { class: 'zona' });
  if (avisoSesionVencida) {
    zonaAviso.append(aviso('info', h('strong', {}, 'Tu sesión venció.'),
      ' Las sesiones duran 30 minutos y no se renuevan. Vuelve a entrar; el último cambio no se guardó.'));
  }
  const entrar = h('button', { type: 'submit', class: 'boton boton--ancho' }, 'Entrar');

  const enviar = async (evento) => {
    evento.preventDefault();
    const t = turno;
    campoCorreo.ponerError(null);
    campoContrasena.ponerError(null);
    entrar.disabled = true;
    const usuario = correo.value.trim();
    const r = await api('POST', '/login', { formulario: { username: usuario, password: contrasena.value } });
    if (!vigente(t)) return;
    entrar.disabled = false;
    if (r.estado === 200) {
      sesion.abrir(r.datos.access_token, usuario);
      avisoSesionVencida = false;
      location.hash = '#/panel';
      return;
    }
    if (r.estado === 422) {
      const { porCampo, general } = erroresPorCampo(r, ['username', 'password']);
      campoCorreo.ponerError(porCampo.username);
      campoContrasena.ponerError(porCampo.password);
      zonaAviso.replaceChildren(...(general.length ? [aviso('error', general.join(' · '))] : []));
      return;
    }
    if (r.estado === 401) {
      contrasena.value = '';
      zonaAviso.replaceChildren(aviso('error', h('strong', {}, `${textoError(r)}.`),
        ' Revisa que estén bien escritos e inténtalo de nuevo.'));
      contrasena.focus();
      return;
    }
    zonaAviso.replaceChildren(aviso('error', h('strong', {}, 'No se pudo iniciar sesión.'), ' ', textoError(r)));
  };

  contenido.replaceChildren(h('section', { class: 'envoltura-login' },
    h('form', { class: 'tarjeta-form', novalidate: true, 'aria-labelledby': 't-login', onsubmit: enviar },
      h('div', { class: 'cabecera__texto' },
        h('h1', { id: 't-login' }, 'Iniciar sesión'),
        h('p', { class: 'suave' }, 'Acceso para el personal de la biblioteca.')),
      zonaAviso,
      campoCorreo.nodo,
      campoContrasena.nodo,
      entrar,
      h('a', { class: 'boton-enlace', href: '#/' }, '¿Vienes a consultar? Ve al catálogo sin cuenta'))));
  correo.focus();
}

// ---------- Panel de la bibliotecaria ----------

const estadoPanel = { pagina: 0, ok: '' };
let panel = null;  // nodos de la vista del panel abierta

function vistaPanel() {
  panel = {
    ok: h('div', { class: 'zona' }),
    formulario: h('div', { class: 'zona' }),
    filas: h('div', { class: 'zona' }),
    paginacion: h('div', { class: 'zona' }),
  };
  contenido.replaceChildren(h('section', { class: 'seccion seccion--panel', 'aria-labelledby': 't-panel' },
    h('div', { class: 'cabecera' },
      h('div', { class: 'cabecera__texto' },
        h('h1', { class: 'titulo', id: 't-panel' }, 'Libros'),
        h('p', { class: 'suave' }, 'Da de alta, edita o da de baja los libros del catálogo.')),
      h('button', { type: 'button', class: 'boton', onclick: () => abrirFormulario(null) },
        icono('mas', 18, 2.4), 'Dar de alta un libro')),
    panel.ok,
    panel.formulario,
    h('div', { class: 'tabla-caja' },
      h('div', { class: 'tabla', role: 'table', 'aria-label': 'Libros del catálogo' },
        h('div', { class: 'tabla__fila tabla__fila--cabeza', role: 'row' },
          ['N.º', 'Nombre', 'Autor', 'Editorial', 'Acciones'].map((c) =>
            h('span', { class: 'encabezado-columna', role: 'columnheader' }, c))),
        panel.filas)),
    panel.paginacion));
  pintarOk();
  cargarTabla();
}

function pintarOk() {
  if (!panel) return;
  panel.ok.replaceChildren(...(estadoPanel.ok ? [aviso('ok', estadoPanel.ok)] : []));
}

async function cargarTabla() {
  const t = ++turno;
  const { pagina } = estadoPanel;
  const irA = (nueva) => { estadoPanel.pagina = nueva; estadoPanel.ok = ''; pintarOk(); cargarTabla(); };
  panel.filas.replaceChildren(
    h('div', { class: 'tabla__cargando', role: 'row', 'aria-live': 'polite' }, 'Cargando libros…'),
    Array.from({ length: 5 }, () => h('div', { class: 'tabla__fila tabla__fila--esqueleto', role: 'row', 'aria-hidden': 'true' },
      barra('28px', 12), barra('70%', 14, true), barra('60%', 12), barra('70%', 12), barra('50%', 12))));
  panel.paginacion.replaceChildren(paginador('Paginación de la tabla', pagina, 0, true, irA));

  try {
    const [cat, libros] = await Promise.all([cargarCatalogos(), pedirLibros(pagina, '')]);
    if (!vigente(t)) return;
    if (libros.length === 0) {
      const [titulo, texto] = pagina === 0
        ? ['Todavía no hay libros', 'Da de alta el primero para que aparezca en el catálogo.']
        : ['No hay más libros en esta página', 'La página anterior era la última. Usa «Anterior» para regresar.'];
      panel.filas.replaceChildren(h('div', { class: 'tabla__mensaje', role: 'row' }, h('h2', {}, titulo), h('p', { class: 'suave' }, texto)));
    } else {
      panel.filas.replaceChildren(...libros.map((l) => h('div', { class: 'tabla__fila', role: 'row' },
        h('span', { class: 'mono suave', role: 'cell' }, l.id),
        h('span', { class: 'tabla__nombre', role: 'cell' }, l.nombre),
        h('span', { role: 'cell' }, nombreDe(cat.autores, l.autor_id)),
        h('span', { class: 'mono', role: 'cell' }, nombreDe(cat.editoriales, l.editorial_id)),
        h('span', { class: 'tabla__acciones', role: 'cell' },
          h('button', { type: 'button', class: 'boton-fila', 'aria-label': `Editar ${l.nombre}`, onclick: () => abrirFormulario(l) }, 'Editar'),
          h('button', { type: 'button', class: 'boton-fila boton-fila--peligro', 'aria-label': `Dar de baja ${l.nombre}`,
            onclick: () => confirmarBaja(l) }, 'Dar de baja')))));
    }
    panel.paginacion.replaceChildren(paginador('Paginación de la tabla', pagina, libros.length, false, irA));
  } catch (error) {
    if (!(error instanceof ErrorApi) || !vigente(t)) throw error;
    panel.filas.replaceChildren(h('div', { class: 'tabla__mensaje', role: 'row' },
      aviso('error', h('strong', {}, 'No se pudo cargar la tabla.'), ' ', error.message)));
    panel.paginacion.replaceChildren();
  }
}

async function abrirFormulario(libro) {
  estadoPanel.ok = '';
  pintarOk();
  let cat;
  try {
    cat = await cargarCatalogos();
  } catch (error) {
    if (!(error instanceof ErrorApi)) throw error;
    panel.formulario.replaceChildren(aviso('error', h('strong', {}, 'No se pueden cargar autores y editoriales.'), ' ', error.message));
    return;
  }

  const contador = h('span', { class: 'contador', 'aria-hidden': 'true' });
  const nombre = h('input', { id: 'f-nombre', class: 'entrada', type: 'text', maxlength: 200,
    oninput: () => { contador.textContent = `${nombre.value.length}/200`; } });
  const autor = h('select', { id: 'f-autor', class: 'lista' }, h('option', { value: '' }, 'Elige un autor'),
    cat.listaAutores.map((a) => h('option', { value: a.id }, a.nombre)));
  const editorial = h('select', { id: 'f-editorial', class: 'lista' }, h('option', { value: '' }, 'Elige una editorial'),
    cat.listaEditoriales.map((e) => h('option', { value: e.id }, e.nombre)));
  nombre.value = libro ? libro.nombre : '';
  autor.value = libro ? String(libro.autor_id) : '';
  editorial.value = libro ? String(libro.editorial_id) : '';
  contador.textContent = `${nombre.value.length}/200`;

  const campos = {
    nombre: campo('f-nombre', 'Nombre', nombre, contador),
    autor_id: campo('f-autor', 'Autor', autor),
    editorial_id: campo('f-editorial', 'Editorial', editorial),
  };
  const zonaAviso = h('div', { class: 'zona' });
  const guardar = h('button', { type: 'submit', class: 'boton' }, 'Guardar');

  const enviar = async (evento) => {
    evento.preventDefault();
    for (const c of Object.values(campos)) c.ponerError(null);
    zonaAviso.replaceChildren();
    guardar.disabled = true;
    const cuerpo = {
      nombre: nombre.value,
      autor_id: autor.value ? Number(autor.value) : null,
      editorial_id: editorial.value ? Number(editorial.value) : null,
    };
    const r = libro
      ? await api('PUT', `/libros/${libro.id}`, { json: cuerpo, conToken: true })
      : await api('POST', '/libros', { json: cuerpo, conToken: true });
    guardar.disabled = false;

    if (r.estado === 200 || r.estado === 201) {
      estadoPanel.ok = `Se guardó «${r.datos.nombre}».`;
      panel.formulario.replaceChildren();
      pintarOk();
      cargarTabla();
      return;
    }
    let porCampo = {};
    let general = [];
    if (r.estado === 422) {
      ({ porCampo, general } = erroresPorCampo(r, Object.keys(campos)));
    } else if (r.estado === 400) {
      // "No existe un autor con este id: N" / "No existe una editorial con ese id: N"
      porCampo[/editorial/.test(textoError(r)) ? 'editorial_id' : 'autor_id'] = textoError(r);
    } else {
      general = [textoError(r)];
    }
    for (const [clave, mensaje] of Object.entries(porCampo)) campos[clave].ponerError(mensaje);
    const partes = [h('strong', {}, 'No se guardó.'), ' '];
    if (Object.keys(porCampo).length) partes.push('Revisa los campos marcados en rojo.');
    if (general.length) partes.push(' ', general.join(' · '));
    zonaAviso.replaceChildren(aviso('error', ...partes));
    const primero = Object.keys(porCampo)[0];
    if (primero) campos[primero].nodo.querySelector('input, select').focus();
  };

  const formulario = h('form', { class: 'formulario', novalidate: true, 'aria-labelledby': 't-form', onsubmit: enviar },
    h('h2', { id: 't-form' }, libro ? `Editar «${libro.nombre}»` : 'Dar de alta un libro'),
    zonaAviso,
    h('div', { class: 'formulario__campos' }, Object.values(campos).map((c) => c.nodo)),
    h('div', { class: 'botones' },
      guardar,
      h('button', { type: 'button', class: 'boton boton--secundario', onclick: () => panel.formulario.replaceChildren() }, 'Cancelar')));
  panel.formulario.replaceChildren(formulario);
  nombre.focus();
}

// ---------- Dar de baja ----------

function abrirDialogo(idTitulo, idTexto, ...partes) {
  dialogo.setAttribute('role', 'alertdialog');
  dialogo.setAttribute('aria-labelledby', idTitulo);
  dialogo.setAttribute('aria-describedby', idTexto);
  dialogo.replaceChildren(h('div', { class: 'dialogo__cuerpo' }, ...partes));
  if (!dialogo.open) dialogo.showModal();
}

function confirmarBaja(libro) {
  const si = h('button', { type: 'button', class: 'boton boton--peligro', onclick: () => darDeBaja(libro, si) }, 'Sí, dar de baja');
  const cancelar = h('button', { type: 'button', class: 'boton boton--secundario', onclick: () => dialogo.close() }, 'Cancelar');
  abrirDialogo('t-baja', 'd-baja',
    h('h2', { id: 't-baja' }, `¿Dar de baja «${libro.nombre}»?`),
    h('p', { id: 'd-baja' }, 'Dejará de aparecer en el catálogo. Esta acción no se puede deshacer.'),
    h('div', { class: 'dialogo__botones' }, cancelar, si));
  cancelar.focus();
}

async function darDeBaja(libro, boton) {
  boton.disabled = true;
  const r = await api('DELETE', `/libros/${libro.id}`, { conToken: true });
  if (r.estado === 204) {
    dialogo.close();
    estadoPanel.ok = `Se dio de baja «${libro.nombre}».`;
    pintarOk();
    cargarTabla();
    return;
  }
  const entendido = h('button', { type: 'button', class: 'boton', onclick: () => dialogo.close() }, 'Entendido');
  if (r.estado === 409) {
    abrirDialogo('t-conflicto', 'd-conflicto',
      h('div', { class: 'dialogo__titulo-icono' }, icono('libroAlerta', 28, 2, AZUL),
        h('h2', { id: 't-conflicto' }, `No se puede dar de baja «${libro.nombre}»`)),
      h('p', { id: 'd-conflicto' }, 'Este libro tiene préstamos registrados. Mientras los tenga, tiene que seguir en el catálogo ',
        'para que se pueda llevar el historial. Cuando ya no tenga préstamos, podrás darlo de baja.'),
      h('span', { class: 'pequeno-mono' }, `Error 409 · ${textoError(r)}`),
      h('div', { class: 'dialogo__botones' }, entendido));
  } else {
    abrirDialogo('t-fallo', 'd-fallo',
      h('h2', { id: 't-fallo' }, `No se pudo dar de baja «${libro.nombre}»`),
      h('p', { id: 'd-fallo', class: 'pequeno-mono' }, r.estado ? `Error ${r.estado} · ${textoError(r)}` : textoError(r)),
      h('div', { class: 'dialogo__botones' }, entendido));
    if (r.estado === 404) cargarTabla();  // ya no estaba: refresca la tabla
  }
  entendido.focus();
}

// ---------- Arranque ----------

window.addEventListener('hashchange', mostrar);
mostrar();
