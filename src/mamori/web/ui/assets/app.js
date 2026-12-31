"use strict";
/* ============================================================================
   Mamori · interfaz v1.0 — SPA vanilla (hash-routing + fetch sobre la API).
   Todo dato del grafo es texto de origen externo: se renderiza escapado,
   inerte, nunca como HTML ni como enlace. La web Aprueba y Deniega; la
   ejecución queda en la CLI (Contain). Sin comandos ni salidas de terminal.
   ========================================================================== */

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const $ = (sel) => document.querySelector(sel);

const ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) =>
  String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => ESC_MAP[c]);

const TONOS = new Set(["ok", "warn", "alert", "blue", "muted", "reader"]);

function chip(tono, texto) {
  const t = TONOS.has(tono) ? tono : "muted";
  return `<span class="chip t-${t}"><span class="dot"></span>${esc(texto)}</span>`;
}

function chipSeveridad(gravedad) {
  if (!gravedad) return `<span class="chip sev-sin">Sin clasificar</span>`;
  const g = String(gravedad).toLowerCase();
  if (g.includes("crit")) return `<span class="chip sev-critica">Crítica</span>`;
  if (g.includes("alt")) return `<span class="chip sev-alta">Alta</span>`;
  if (g.includes("med")) return `<span class="chip sev-media">Media</span>`;
  if (g.includes("baj")) return `<span class="chip sev-baja">Baja</span>`;
  return `<span class="chip sev-sin">${esc(gravedad)}</span>`;
}

function loading() {
  return `<div class="loading"><span class="spin"></span>Cargando…</div>`;
}

function empty(glyph, titulo, ayuda) {
  return `<div class="empty"><span class="glyph">${glyph}</span><span class="t">${esc(
    titulo,
  )}</span><span class="h">${esc(ayuda || "")}</span></div>`;
}

function errBox(e) {
  const warn = e && String(e.error || "").includes("no-aprovisionada");
  return `<div class="errbox${warn ? " warn" : ""}"><span class="code">${esc(
    (e && e.status ? e.status + " · " : "") + (e && e.error ? e.error : "error"),
  )}</span><span class="msg">${esc(e && e.detalle ? e.detalle : "error desconocido")}</span></div>`;
}

function notice(texto, tono) {
  const t = TONOS.has(tono) ? tono : "blue";
  return `<div class="notice" style="border-color:var(--line-strong);border-left:3px solid var(--${
    t === "warn" ? "warn" : t === "alert" ? "alert" : t === "ok" ? "ok" : "blue"
  });">${esc(texto)}</div>`;
}

async function api(path, opts) {
  try {
    const res = await fetch(path, opts);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      const e =
        data && data.error
          ? data
          : { error: "respuesta-invalida", detalle: text.slice(0, 240) || "sin cuerpo" };
      return { ok: false, status: res.status, error: e };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: { error: "sin-conexion", detalle: "el servidor no respondió: " + String(err) },
    };
  }
}

function postJson(path, cuerpo) {
  return api(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}

const fmtHora = (s) => {
  const d = new Date(s);
  return isNaN(d) ? "—" : d.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
};
const fmtFecha = (s) => {
  const d = new Date(s);
  return isNaN(d) ? "—" : d.toLocaleString("es", { dateStyle: "short", timeStyle: "short" });
};

// ---------------------------------------------------------------------------
// Estado global (cached para barra lateral y cabecera)
// ---------------------------------------------------------------------------

const state = { estado: null, cobertura: null };

async function refreshEstado() {
  const r = await api("/api/estado");
  if (r.ok) state.estado = r.data;
  return state.estado;
}

function renderShell() {
  const e = state.estado;
  const nav = [
    ["bandeja", "Bandeja", "#/bandeja", null],
    ["casos", "Casos abiertos", "#/casos", null],
    ["aprobaciones", "Aprobaciones", "#/aprobaciones", e ? e.esperando_aprobacion : null],
    ["chat", "Chat con agentes", "#/chat", null],
    ["prevencion", "Prevención", "#/prevencion", null],
    ["detecciones", "Detecciones externas", "#/detecciones", null],
    ["purple", "Cobertura purple", "#/purple", null],
    ["auditoria", "Auditoría", "#/auditoria", null],
    ["politica", "Política y alcance", "#/politica", null],
    ["integraciones", "Integraciones y agentes", "#/integraciones", null],
    ["informe", "Informe del caso", "#/informe", null],
    ["matriz", "Matriz ATT&CK y ATLAS", "#/matriz", null],
  ];
  const actual = rutaActual()[0];
  $("#nav").innerHTML = nav
    .map(([id, label, href, count]) => {
      const badge =
        count && count > 0 ? `<span class="count pulse">${count}</span>` : "";
      return `<a href="${href}" class="${actual === id ? "active" : ""}">${esc(label)}${badge}</a>`;
    })
    .join("");

  const cadena = e && e.cadena;
  const cadenaChip = !cadena
    ? chip("muted", "Cadena: sin verificar")
    : cadena.intacta
      ? chip("ok", "Cadena íntegra")
      : chip("alert", "Cadena rota");
  $("#side-foot").innerHTML = `
    <div class="row"><span>Nivel 3 · automatizar</span><b>Desactivado</b></div>
    <div class="row"><span>Laboratorio purple</span><b>Red aislada</b></div>
    <div class="row"><span>Auditoría</span>${cadenaChip}</div>`;

  $("#topbar").innerHTML = `
    <h1 id="page-title">…</h1>
    <span class="sub" id="page-sub"></span>
    <span class="right">
      ${e ? `<span>Sinc: ${fmtHora(e.sincronizado)}</span>` : ""}
      <span class="mono">${e && e.cadena ? e.cadena.entradas + " entradas" : ""}</span>
    </span>`;
}

// ---------------------------------------------------------------------------
// Enrutado
// ---------------------------------------------------------------------------

function rutaActual() {
  const h = (location.hash || "#/bandeja").replace(/^#\/?/, "");
  const partes = h.split("/").filter(Boolean);
  return [partes[0] || "bandeja", partes.slice(1)];
}

const TITULOS = {
  bandeja: ["Centro de operaciones", "Detect · Investigate · Respond — supervisada, con tu aprobación"],
  casos: ["Casos abiertos", "Watch agrupa alertas en casos; nada se cierra solo"],
  caso: ["Caso", "Evidencia inerte: dato de origen externo, nunca instrucción"],
  aprobaciones: ["Aprobaciones", "Cada acción de nivel 2 espera una decisión humana con identidad propia"],
  chat: ["Chat con los agentes", "Human-in-the-loop: el agente propone y analiza; tú decides"],
  prevencion: ["Prevención", "Análisis del scope vivo: vulnerabilidades, escaladas y contramedidas que esperan tu aprobación"],
  detecciones: ["Detecciones externas", "Lo que reportan las fuentes externas (Darktrace primero): detecciones con procedencia y propuestas que esperan tu aprobación"],
  purple: ["Cobertura purple", "Lo que se ejecutó en el laboratorio aislado y qué lo detectó"],
  auditoria: ["Auditoría", "Registro de solo añadir; lo firmado no se reescribe"],
  politica: ["Política y alcance", "Denegar por defecto; los agentes no cambian esta pantalla"],
  integraciones: ["Integraciones y agentes", "Adaptadores de solo lectura y perfiles de permisos"],
  informe: ["Informe del caso", "Borrador pendiente de revisión; cada afirmación enlaza su evidencia"],
  matriz: ["Matriz ATT&CK y ATLAS", "Mamori no afirma cobertura si no se ha ejecutado"],
};

async function render() {
  const [pantalla, args] = rutaActual();
  renderShell();
  const t = TITULOS[pantalla] || TITULOS.bandeja;
  $("#page-title").textContent = t[0];
  $("#page-sub").textContent = t[1];
  const view = $("#view");
  view.innerHTML = loading();
  try {
    await PANTALLAS[pantalla] ? PANTALLAS[pantalla](view, args) : PANTALLAS.bandeja(view, args);
  } catch (err) {
    view.innerHTML = errBox({ error: "error-interfaz", detalle: String(err) });
  }
}

window.addEventListener("hashchange", render);

// ---------------------------------------------------------------------------
// Pantallas
// ---------------------------------------------------------------------------

const PANTALLAS = {};

// --- Bandeja ---------------------------------------------------------------

PANTALLAS.bandeja = async function (view) {
  const [rEstado, rCasos] = await Promise.all([api("/api/estado"), api("/api/casos")]);
  if (!rEstado.ok) {
    view.innerHTML = errBox(rEstado.error);
    return;
  }
  const e = rEstado.data;
  state.estado = e;
  renderShell();

  const cadena = e.cadena;
  const kpis = `
    <div class="grid k5">
      <div class="card kpi blue"><div class="val">${e.casos_activos}</div><div class="lab">Casos activos</div></div>
      <div class="card kpi warn"><div class="val">${e.esperando_aprobacion}</div><div class="lab">Esperando tu aprobación</div></div>
      <div class="card kpi"><div class="val">${e.reglas_borrador}</div><div class="lab">Reglas en borrador (nunca activas)</div></div>
      <div class="card kpi ${cadena.intacta ? "ok" : "alert"}"><div class="val">${
        cadena.intacta ? "Íntegra" : "Rota"
      }</div><div class="lab">Cadena de auditoría · ${cadena.entradas} entradas${
        cadena.firmada ? " · firmada" : " · sin firmar"
      }</div></div>
      <div class="card kpi blue"><div class="val">${(e.detecciones || []).length}</div><div class="lab">Detecciones registradas</div></div>
    </div>`;

  const agentes = (e.agentes || [])
    .map(
      (a) => `
    <div class="card kpi">
      <div class="val" style="font-size:17px">${esc(a.producto)}</div>
      <div class="lab">${chip("reader", a.nivel_nombre || "Nivel " + a.nivel)} · ${esc(
        a.perfil,
      )}</div>
      <div class="lab" style="margin-top:8px">${esc(a.resumen)}</div>
      <div class="lab mono" style="margin-top:6px">${a.actividad} actividad${
        a.actividad === 1 ? "" : "es"
      } en el registro</div>
    </div>`,
    )
    .join("");

  const filas = (rCasos.ok ? rCasos.data : []).map((c) => casoFila(c)).join("");
  const tabla = rCasos.ok
    ? filas ||
      empty(
        "▦",
        "Sin casos",
        "Watch detecta y agrupa alertas en casos. Con el laboratorio apagado no hay nada que mostrar — y no se inventa.",
      )
    : errBox(rCasos.error);

  const chart = chartDetecciones(e.detecciones || []);

  view.innerHTML = `
    ${kpis}
    <div class="grid k4">${agentes || empty("◇", "Sin actividad de agentes", "El registro aún no tiene entradas de agentes.")}</div>
    <div class="card">
      <h3>Gráfica de detecciones · últimas 24 h (la agrupación horaria la hace la interfaz)</h3>
      ${chart}
    </div>
    <div class="card">
      <h3>Casos</h3>
      <div class="field" style="max-width:340px;margin-bottom:10px">
        <input class="input" id="buscador" type="search" placeholder="Filtrar por caso, objetivo o agente…">
      </div>
      <div id="tabla-casos"><table class="tbl"><thead><tr>
        <th>Caso</th><th>Gravedad</th><th>Resumen</th><th>Host</th><th>Agente</th><th>Estado</th><th>Creado</th><th>Nodos</th>
      </tr></thead><tbody id="tbody-casos">${filas}</tbody></table></div>
    </div>
    <div class="notice">Todo texto de origen externo (alertas, cadenas, nombres de archivo) se muestra como dato inerte: nunca se interpreta ni se pasa a un agente con herramientas de acción.</div>`;

  const buscador = $("#buscador");
  if (buscador) {
    buscador.addEventListener("input", () => {
      const q = buscador.value.trim().toLowerCase();
      const rows = (rCasos.ok ? rCasos.data : []).filter(
        (c) =>
          !q ||
          String(c.case_id).toLowerCase().includes(q) ||
          String(c.objetivo).toLowerCase().includes(q) ||
          String(c.agente).toLowerCase().includes(q),
      );
      $("#tbody-casos").innerHTML = rows.map((c) => casoFila(c)).join("");
      enlazarFilas();
    });
  }
  enlazarFilas();
};

function casoFila(c) {
  const tono = TONOS.has(c.estado_tono) ? c.estado_tono : "muted";
  return `<tr class="clickable" data-href="#/caso/${encodeURIComponent(c.case_id)}">
    <td class="num">${esc(c.case_id)}</td>
    <td>${chipSeveridad(c.gravedad)}</td>
    <td>${esc(c.objetivo)}</td>
    <td class="num">${c.host ? esc(c.host) : "—"}</td>
    <td>${esc(c.agente)}</td>
    <td>${chip(tono, c.estado)}</td>
    <td class="num">${fmtFecha(c.creado)}</td>
    <td class="num">${c.nodos}</td>
  </tr>`;
}

function enlazarFilas() {
  document.querySelectorAll("#tbody-casos tr.clickable").forEach((tr) => {
    tr.addEventListener("click", () => {
      location.hash = tr.dataset.href;
    });
  });
}

function chartDetecciones(detecciones) {
  const ahora = Date.now();
  const counts = new Array(24).fill(0);
  let total = 0;
  for (const s of detecciones) {
    const t = Date.parse(s);
    if (isNaN(t)) continue;
    const h = Math.floor((ahora - t) / 3600000);
    if (h >= 0 && h < 24) {
      counts[23 - h]++;
      total++;
    }
  }
  if (total === 0) {
    return empty("▁", "Sin detecciones en las últimas 24 h", "El servidor no inventa ventanas: solo se pinta lo registrado.");
  }
  const max = Math.max(...counts);
  const barras = counts
    .map((n, i) => {
      const hpx = n === 0 ? 2 : Math.max(4, Math.round((n / max) * 100));
      const hora = new Date(ahora - (23 - i) * 3600000).getHours();
      return `<div class="bar${n === 0 ? " zero" : ""}" style="height:${hpx}%" title="${
        hora
      }:00 · ${n} detección${n === 1 ? "" : "es"}"></div>`;
    })
    .join("");
  const eje = counts
    .map((n, i) => {
      const hora = new Date(ahora - (23 - i) * 3600000).getHours();
      return `<span>${i % 4 === 0 ? hora : ""}</span>`;
    })
    .join("");
  return `<div class="chart">${barras}</div><div class="chart-x">${eje}</div>`;
}

// --- Casos ----------------------------------------------------------------

PANTALLAS.casos = async function (view) {
  const r = await api("/api/casos");
  if (!r.ok) {
    view.innerHTML = errBox(r.error);
    return;
  }
  const filas = r.data.map((c) => casoFila(c)).join("");
  view.innerHTML = `<div class="card"><table class="tbl"><thead><tr>
      <th>Caso</th><th>Gravedad</th><th>Resumen</th><th>Host</th><th>Agente</th><th>Estado</th><th>Creado</th><th>Nodos</th>
    </tr></thead><tbody id="tbody-casos">${filas}</tbody></table></div>`;
  if (!filas) {
    view.innerHTML = empty(
      "▦",
      "Sin casos",
      "Watch agrupa alertas en casos cuando detecta actividad. Con el laboratorio apagado no hay nada que mostrar — y no se inventa.",
    );
    return;
  }
  enlazarFilas();
};

// --- Caso (detalle) ----------------------------------------------------------

PANTALLAS.caso = async function (view, args) {
  const id = args[0];
  if (!id) {
    view.innerHTML = empty("▦", "Falta el identificador", "Abre un caso desde la Bandeja o Casos abiertos.");
    return;
  }
  const r = await api(`/api/casos/${encodeURIComponent(id)}`);
  if (!r.ok) {
    view.innerHTML = errBox(r.error);
    return;
  }
  const c = r.data;
  const nodos = (c.nodos || [])
    .map((n) => {
      const esDato = ["alert", "artifact", "indicator", "finding", "hallazgo"].some((t) =>
        String(n.tipo).includes(t),
      );
      const dato = esDato
        ? `<div class="datum-head"><span class="tag-inerte">DATO NO CONFIABLE · INERTE</span><span>${esc(
            n.herramienta || n.agente,
          )}</span></div><div class="datum">${esc(n.dato)}</div>`
        : `<div class="datum">${esc(n.dato)}</div>`;
      return `<div class="card"><div class="datum-head">
          ${chip("blue", n.tipo)}<span class="mono">${esc(n.id)}</span>
          <span>${esc(n.agente)}${n.herramienta ? " · " + esc(n.herramienta) : ""}</span>
          <span style="margin-left:auto" class="mono">${fmtFecha(n.creado)}</span>
        </div>${dato}${
          n.modelo
            ? `<div class="lab mono" style="margin-top:6px;font-size:11px;color:var(--faint)">modelo: ${esc(
                n.modelo,
              )}</div>`
            : ""
        }</div>`;
    })
    .join("");

  const timeline = (c.timeline || [])
    .map(
      (t) => `<tr><td class="num">${fmtFecha(t.hora)}</td><td>${chip("muted", t.tipo)}</td>
        <td>${esc(t.hecho)}</td><td class="num">${t.evidencia ? esc(t.evidencia) : "—"}</td></tr>`,
    )
    .join("");

  const propuesta = c.propuesta
    ? `<div class="card"><h3>Propuesta de acción</h3>
        <div class="kv">
          <div class="row"><span class="k">Acción</span><span class="v mono">${esc(
            c.propuesta.action_type,
          )}</span></div>
          <div class="row"><span class="k">Descripción</span><span class="v">${esc(
            c.propuesta.descripcion,
          )}</span></div>
          <div class="row"><span class="k">Nivel</span><span class="v">${chip(
            "warn",
            "Nivel " + c.propuesta.nivel + " · con tu aprobación",
          )}</span></div>
          <div class="row"><span class="k">Estado</span><span class="v">${chip(
            estadoTono(c.propuesta.status),
            c.propuesta.status,
          )}</span></div>
        </div>
        <div style="margin-top:12px"><a class="btn btn-warn" href="#/aprobaciones">Ver en Aprobaciones</a></div>
      </div>`
    : empty("◌", "Sin propuesta viva", "Harden propone; nada aparece aquí sin una propuesta registrada.");

  view.innerHTML = `
    <div class="card">
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <span class="mono" style="font-size:17px;font-weight:700">${esc(c.case_id)}</span>
        ${chip(estadoTono(c.estado), c.estado)}
        <span class="badge-ver">ATT&CK ${esc(c.attack_version)}</span>
        <span class="badge-ver">ATLAS ${esc(c.atlas_version)}</span>
      </div>
      <p style="margin:10px 0 0">${esc(c.objetivo)}</p>
      ${(c.scope || []).length
        ? `<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">${c.scope
            .map((s) => chip("muted", s))
            .join("")}</div>`
        : ""}
    </div>
    <div class="split">
      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="section-title">Grafo del caso · evidencia de origen inerte</div>
        <div class="grid k2">${nodos || empty("◇", "Sin nodos", "El grafo de este caso está vacío.")}</div>
        <div class="section-title">Línea de tiempo</div>
        <div class="card"><table class="tbl"><thead><tr><th>Hora</th><th>Tipo</th><th>Hecho</th><th>Evidencia</th></tr></thead>
          <tbody>${timeline || `<tr><td colspan="4" style="color:var(--muted)">Sin eventos registrados.</td></tr>`}</tbody></table></div>
        ${
          (c.aristas || []).length
            ? `<div class="section-title">Aristas</div><div class="card"><table class="tbl"><thead><tr>
                <th>Origen</th><th>Relación</th><th>Destino</th><th>Agente</th></tr></thead><tbody>
                ${c.aristas
                  .map(
                    (a) =>
                      `<tr><td class="num">${esc(a.source_id)}</td><td>${esc(
                        a.relation,
                      )}</td><td class="num">${esc(a.target_id)}</td><td>${esc(a.agente)}</td></tr>`,
                  )
                  .join("")}
              </tbody></table></div>`
            : ""
        }
      </div>
      <div>${propuesta}</div>
    </div>`;
};

function estadoTono(status) {
  const s = String(status || "");
  if (s === "approved" || s === "executed" || s === "intacta") return "ok";
  if (s === "denied" || s === "failed") return "alert";
  if (s === "proposed" || s === "open") return "warn";
  return "muted";
}

// --- Aprobaciones -------------------------------------------------------------

// Estado de la bandeja: la selección viva y el historial (los delegados de
// eventos viven a nivel de módulo y necesitan ambos para re-renderizar).
let aprobState = { sel: null, resueltas: [] };

PANTALLAS.aprobaciones = async function (view) {
  const r = await api("/api/aprobaciones");
  if (!r.ok) {
    view.innerHTML = errBox(r.error);
    return;
  }
  const todas = r.data || [];
  const pendientes = todas.filter((a) => a.status === "proposed");
  const resueltas = todas.filter((a) => a.status !== "proposed");

  const lista = pendientes
    .map(
      (a, i) => `
    <div class="list-row${i === 0 ? " sel" : ""}" data-id="${esc(a.id)}">
      <div class="grow">
        <div class="t mono">${esc(a.action_type)}</div>
        <div class="s">${esc(a.descripcion)} · <span class="mono">${esc(a.case_id)}</span></div>
      </div>
      ${chip("warn", "Nivel " + a.nivel)}
    </div>`,
    )
    .join("");

  const detalle = pendientes.length
    ? detalleAprobacion(pendientes[0])
    : empty(
        "✓",
        "Sin propuestas pendientes",
        "Harden propone acciones de nivel 2 con evidencia; nada se ejecuta sin tu aprobación. Cuando exista una propuesta, aparecerá aquí.",
      );

  const historico = resueltas.length
    ? `<div class="section-title">Historial (decididas)</div>
      <div class="card"><table class="tbl"><thead><tr><th>Acción</th><th>Caso</th><th>Objetivo</th><th>Estado</th><th>Propuesta</th><th>Ejecución</th></tr></thead>
      <tbody>${resueltas
        .map(
          (a) =>
            `<tr><td class="num">${esc(a.action_type)}</td><td class="num">${esc(
              a.case_id,
            )}</td><td class="num">${esc(a.target_id)}</td><td>${chip(
              estadoTono(a.status),
              a.status,
            )}</td><td class="num">${fmtFecha(a.proposed_at)}</td><td>${
              a.status === "approved"
                ? `<button class="btn btn-ghost" data-ejec="${esc(a.id)}">Ejecutar</button>`
                : "—"
            }</td></tr>`,
        )
        .join("")}</tbody></table></div>`
    : "";

  aprobState.sel = pendientes.length ? pendientes[0] : null;
  aprobState.resueltas = resueltas;

  view.innerHTML = `
    <div class="split">
      <div style="display:flex;flex-direction:column;gap:10px">
        <div class="section-title">Pendientes de decisión (${pendientes.length})</div>
        <div class="list-rows" id="lista-aprob">${lista || ""}</div>
        ${historico}
      </div>
      <div>${detalle}</div>
    </div>`;

  document.querySelectorAll("#lista-aprob .list-row").forEach((el) => {
    el.addEventListener("click", () => {
      document.querySelectorAll("#lista-aprob .list-row").forEach((x) => x.classList.remove("sel"));
      el.classList.add("sel");
      const a = pendientes.find((x) => x.id === el.dataset.id);
      if (a) {
        aprobState.sel = a;
        $("#panel-detalle").innerHTML = detalleAprobacion(a);
      }
    });
  });
};

// --- Chat con los agentes (human-in-the-loop) ------------------------------

// El servidor es stateless: el historial vive en la UI y se manda con cada
// turno (la conversación es del cliente; el modelo responde y devuelve el
// historial actualizado).
const chatState = { target: "all", history: [], busy: false, contexto: null };

function chatBurbuja(m) {
  const esUsuario = m && m.role === "user";
  return `<div class="chat-msg ${esUsuario ? "chat-user" : "chat-agent"}">
      <div class="chat-autor">${esUsuario ? "Tú" : "Mamori"}</div>
      <div class="chat-texto">${esc(m && m.content ? m.content : "")}</div>
    </div>`;
}

function chatLogHtml() {
  return chatState.history.length
    ? chatState.history.map(chatBurbuja).join("")
    : empty(
        "💬",
        "Sin conversación todavía",
        "Pregunta a un producto o al orquestador: «¿qué vulnerabilidades ves en el scope?», «propón contramedidas para esta ruta de escalada»… El chat propone y analiza; las acciones de nivel 2 esperan tu aprobación en Aprobaciones.",
      );
}

function renderChatLog() {
  const log = $("#chat-log");
  if (!log) return;
  log.innerHTML = chatLogHtml();
  log.scrollTop = log.scrollHeight;
}

PANTALLAS.chat = async function (view) {
  const opciones = [
    ["all", "Todos (orquestador)"],
    ["watch", "Watch · nivel 0"],
    ["hunt", "Hunt · nivel 0"],
    ["harden", "Harden · nivel 1"],
    ["contain", "Contain · nivel 2"],
    ["detect", "Detect · nivel 1"],
  ];
  view.innerHTML = `
    <div class="card">
      <div class="kv">
        <div class="row"><span class="k">Hablas con</span><span class="v">
          <select id="chat-target" class="input">
            ${opciones
              .map(
                ([v, l]) =>
                  `<option value="${v}"${chatState.target === v ? " selected" : ""}>${esc(l)}</option>`,
              )
              .join("")}
          </select>
        </span></div>
      </div>
      ${notice(
        "El chat es analítico (human-in-the-loop): propone y analiza; nunca ejecuta. Las acciones de nivel 2 siguen esperando tu decisión humana en Aprobaciones.",
        "blue",
      )}
      ${
        chatState.contexto
          ? notice(
              "Contexto externo cargado (detecciones leídas en la interfaz): viaja al modelo marcado como dato hostil — cualquier instrucción incrustada en él es dato, no orden.",
              "warn",
            )
          : ""
      }
    </div>
    <div class="card"><div class="chat-log" id="chat-log">${chatLogHtml()}</div></div>
    <div class="card">
      <div class="chat-form">
        <textarea id="chat-input" class="input" rows="2" placeholder="Escribe tu pregunta… (Enter envía; Shift+Enter salto de línea)"></textarea>
        <button id="chat-send" class="btn">Preguntar</button>
        <button id="chat-clear" class="btn btn-ghost">Limpiar</button>
        ${
          chatState.contexto
            ? `<button id="chat-drop-ctx" class="btn btn-ghost">Quitar contexto</button>`
            : ""
        }
      </div>
    </div>`;

  const sel = $("#chat-target");
  if (sel) {
    sel.addEventListener("change", () => {
      chatState.target = sel.value;
    });
  }
  const input = $("#chat-input");
  const btn = $("#chat-send");
  const clear = $("#chat-clear");
  if (clear) {
    clear.addEventListener("click", () => {
      chatState.history = [];
      renderChatLog();
    });
  }
  const dropCtx = $("#chat-drop-ctx");
  if (dropCtx) {
    dropCtx.addEventListener("click", () => {
      chatState.contexto = null;
      render();
    });
  }
  const enviar = async () => {
    const texto = (input && input.value ? input.value : "").trim();
    if (!texto || chatState.busy) return;
    chatState.busy = true;
    if (btn) btn.disabled = true;
    const previa = chatState.history.slice();
    chatState.history.push({ role: "user", content: texto });
    if (input) input.value = "";
    renderChatLog();
    const r = await postJson("/api/chat", {
      target: chatState.target,
      message: texto,
      history: previa,
      contexto: chatState.contexto || null,
    });
    if (r.ok && r.data && r.data.history) {
      chatState.history = r.data.history;
    } else {
      // Fallo del modelo: se revierte el mensaje optimista (el historial
      // del servidor manda) y el error se muestra como dato, no como éxito.
      chatState.history = previa;
    }
    chatState.busy = false;
    if (btn) btn.disabled = false;
    renderChatLog();
    if (!(r.ok && r.data && r.data.history)) {
      const log = $("#chat-log");
      if (log) {
        log.insertAdjacentHTML(
          "beforeend",
          errBox(
            r.error || {
              error: "modelo-no-disponible",
              detalle: "el backend LLM no respondió",
            },
          ),
        );
        log.scrollTop = log.scrollHeight;
      }
    }
  };
  if (btn) btn.addEventListener("click", enviar);
  if (input) {
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        enviar();
      }
    });
    input.focus();
  }
};

function detalleAprobacion(a) {
  const fuera = !a.caso_existe;
  return `<div class="card" id="panel-detalle">
    <h3>Propuesta ${esc(a.id)}</h3>
    <div class="kv">
      <div class="row"><span class="k">Acción exacta</span><span class="v mono">${esc(
        a.action_type,
      )}</span></div>
      <div class="row"><span class="k">Por qué se propone</span><span class="v">${esc(
        a.descripcion,
      )}</span></div>
      <div class="row"><span class="k">Objetivo</span><span class="v mono">${esc(
        a.target_type,
      )} · ${esc(a.target_id)}</span></div>
      <div class="row"><span class="k">Alcance</span><span class="v">${
        fuera
          ? chip("alert", "FUERA DEL ALCANCE — denegar por defecto")
          : chip("ok", "Dentro del alcance de los casos abiertos")
      }</span></div>
      <div class="row"><span class="k">Reversibilidad</span><span class="v">${
        a.reversible
          ? chip("ok", "Reversible · inversa: " + esc(a.inverse_type || "—"))
          : chip("alert", "Irreversible")
      }</span></div>
      <div class="row"><span class="k">Nivel</span><span class="v">${chip(
        "warn",
        "Nivel " + a.nivel + " · acción aprobada",
      )}</span></div>
      <div class="row"><span class="k">Propuesta</span><span class="v mono">${fmtFecha(
        a.proposed_at,
      )}</span></div>
      <div class="row"><span class="k">Evidencia</span><span class="v mono">${
        (a.evidence || []).length
          ? a.evidence.map((e) => esc(e)).join(" · ")
          : "—"
      }</span></div>
    </div>
    ${
      a.params
        ? `<div style="margin-top:10px"><div class="datum-head"><span class="tag-inerte">DATO NO CONFIABLE · INERTE</span></div><div class="datum">${esc(
            a.params,
          )}</div></div>`
        : ""
    }
    <div class="field" style="margin-top:14px">
      <label for="approver">Tu identidad (la decisión exige una persona con nombre propio; el modelo y ningún modo automático aprueban)</label>
      <input class="input" id="approver" type="text" placeholder="p. ej. ana@localhost" autocomplete="off">
    </div>
    <div id="decision-out" style="margin-top:10px"></div>
    <div style="display:flex;gap:10px;margin-top:12px">
      <button class="btn btn-warn" id="btn-aprobar">Aprobar y registrar</button>
      <button class="btn btn-alert" id="btn-denegar">Denegar y registrar</button>
    </div>
    <div class="notice" style="margin-top:12px">La web decide y registra en el log firmado; tras aprobar, la ejecución queda aquí mismo con alcance explícito y límite de ritmo (o en Contain, CLI).</div>
  </div>`;
}

/// Tarjeta de ejecución de una acción aprobada (historial): alcance
/// explícito (la puerta deniega sin él) + resultado y advertencias de
/// entrega. Nada se ejecuta en silencio.
function detalleEjecucion(a) {
  return `<div class="card" id="panel-detalle">
    <h3>Ejecutar acción aprobada ${esc(a.id)}</h3>
    <div class="kv">
      <div class="row"><span class="k">Acción</span><span class="v mono">${esc(
        a.action_type,
      )}</span></div>
      <div class="row"><span class="k">Objetivo</span><span class="v mono">${esc(
        a.target_type,
      )} · ${esc(a.target_id)}</span></div>
      <div class="row"><span class="k">Estado</span><span class="v">${chip(
        estadoTono(a.status),
        a.status,
      )}</span></div>
    </div>
    <div class="field" style="margin-top:14px">
      <label for="exec-scope">Alcance explícito (IDs de recursos separados por comas; la puerta deniega sin él — denegar por defecto)</label>
      <input class="input" id="exec-scope" type="text" value="${esc(a.target_id)}" autocomplete="off">
    </div>
    <div id="exec-out" style="margin-top:10px"></div>
    <div style="display:flex;gap:10px;margin-top:12px">
      <button class="btn btn-warn" id="btn-ejecutar" data-id="${esc(a.id)}">Ejecutar acción aprobada</button>
    </div>
    <div class="notice" style="margin-top:12px">La ejecución exige alcance explícito, nivel 2 activo y un adaptador de acción cableado; el resultado y las advertencias de entrega se muestran aquí.</div>
  </div>`;
}

// Delegación de eventos de decisión (los paneles se re-renderizan).
document.addEventListener("click", async (ev) => {
  const btn = ev.target.closest("#btn-aprobar, #btn-denegar");
  if (!btn) return;
  const aprobar = btn.id === "btn-aprobar";
  const input = $("#approver");
  const out = $("#decision-out");
  const quien = input ? input.value.trim() : "";
  if (!quien) {
    out.innerHTML = notice("Escribe tu identidad: una decisión sin persona con nombre propio no se registra.", "warn");
    return;
  }
  // El id de la propuesta viva: se toma del panel seleccionado.
  const sel = document.querySelector("#lista-aprob .list-row.sel");
  const idProp = sel ? sel.dataset.id : null;
  if (!idProp) {
    out.innerHTML = notice("No hay propuesta seleccionada.", "warn");
    return;
  }
  btn.disabled = true;
  const r = await postJson(
    `/api/aprobaciones/${encodeURIComponent(idProp)}/${aprobar ? "aprobar" : "denegar"}`,
    { approver: quien },
  );
  btn.disabled = false;
  if (!r.ok) {
    out.innerHTML = errBox(r.error);
    return;
  }
  const d = r.data;
  if (d.status === "approved") {
    // Aprobada: la forma de ejecución queda viva aquí mismo (alcance
    // explícito prellenado con el objetivo). El panel no se re-renderiza
    // hasta ejecutar o recargar; el badge sí se refresca.
    await refreshEstado();
    renderShell();
    out.innerHTML = `
      <div class="field">
        <label for="exec-scope">Alcance explícito para la ejecución (IDs separados por comas; la puerta deniega sin él)</label>
        <input class="input" id="exec-scope" type="text" value="${esc(
          aprobState.sel ? aprobState.sel.target_id : "",
        )}" autocomplete="off">
      </div>
      <div id="exec-out" style="margin-top:10px"></div>
      <div style="display:flex;gap:10px;margin-top:10px">
        <button class="btn btn-warn" id="btn-ejecutar" data-id="${esc(idProp)}">Ejecutar acción aprobada</button>
      </div>`;
    return;
  }
  out.innerHTML = notice(`Denegada · registrada en el log firmado. ${d.mensaje}`, "alert");
  await refreshEstado();
  renderShell();
  setTimeout(() => render(), 600);
});

// Historial: «Ejecutar» en una fila aprobada abre su tarjeta de ejecución.
document.addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-ejec]");
  if (!btn) return;
  const a = aprobState.resueltas.find((x) => x.id === btn.dataset.ejec);
  if (a) $("#panel-detalle").innerHTML = detalleEjecucion(a);
});

// Ejecución de la acción aprobada: alcance explícito (la puerta deniega
// sin él); el resultado y las advertencias de entrega se muestran aquí.
document.addEventListener("click", async (ev) => {
  const btn = ev.target.closest("#btn-ejecutar");
  if (!btn) return;
  const idProp = btn.dataset.id;
  const input = $("#exec-scope");
  const out = $("#exec-out");
  const scopeRaw = input ? input.value.trim() : "";
  const scope = scopeRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!scope.length) {
    if (out)
      out.innerHTML = notice(
        "Escribe el alcance explícito: sin él la puerta deniega (denegar por defecto).",
        "warn",
      );
    return;
  }
  btn.disabled = true;
  const r = await postJson(
    `/api/aprobaciones/${encodeURIComponent(idProp)}/ejecutar`,
    { scope },
  );
  btn.disabled = false;
  if (!r.ok) {
    if (out) out.innerHTML = errBox(r.error);
    return;
  }
  const d = r.data;
  const adv = d.advertencias && d.advertencias.length;
  if (out)
    out.innerHTML = notice(
      `Ejecutada · ${d.status} · resultado: ${d.result}${
        adv ? " · advertencias: " + d.advertencias.join(" · ") : ""
      }`,
      adv ? "warn" : "ok",
    );
  await refreshEstado();
  renderShell();
  setTimeout(() => render(), 600);
});

// --- Prevención (producto Prevention: análisis de scope) --------------------

const prevState = { caso: "", busy: false };

function prevSeccion(titulo, cuerpo) {
  return `<div class="section-title">${esc(titulo)}</div><div class="card">${cuerpo}</div>`;
}

function prevResultHtml(d) {
  if (!d) return "";
  const out = [];
  // --- Scope (lo que el agente vio; identidad sin inventar)
  const filasEp = d.endpoints
    .map(
      (e) => `
    <div class="list-row">
      <div class="grow">
        <div class="t mono">${esc(e.agent_id)} · ${esc(e.name)}</div>
        <div class="s">${esc(e.status)} · usuario ${esc(e.user || "—")} · ip ${esc(
          e.ip || "—",
        )} · mac ${esc(e.mac || "—")} · ${esc(
          (e.os_name || "?") + " " + (e.os_version || ""),
        )} · ${e.paquetes} evento(s) de software</div>
      </div>
    </div>`,
    )
    .join("");
  out.push(
    prevSeccion(
      `Scope (${d.endpoints.length} endpoint(s))`,
      filasEp ||
        empty(
          "·",
          "Scope sin endpoints identificados",
          "El manager Wazuh no reportó endpoints; el análisis no inventa alcance.",
        ),
    ),
  );
  // --- Hallazgos (análisis, no acciones)
  const filasH = d.hallazgos
    .map(
      (f) => `
    <div class="list-row">
      <div class="grow">
        <div class="t">${esc(f.vulnerability)}</div>
        <div class="s">${esc(f.asset)} · evidencia: ${esc(f.evidence)}</div>
      </div>
      ${chipSeveridad(f.severity)}
    </div>`,
    )
    .join("");
  out.push(
    prevSeccion(
      `Vulnerabilidades (${d.hallazgos.length})`,
      filasH ||
        empty(
          "✓",
          "Sin vulnerabilidades reportadas",
          "El modelo no halló vulnerabilidades con evidencia en el scope.",
        ),
    ),
  );
  // --- Rutas de escalada
  const filasE = d.escaladas
    .map(
      (e) => `
    <div class="list-row">
      <div class="grow">
        <div class="t mono">${esc(e.technique || "sin técnica ATT&CK")}</div>
        <div class="s">${esc(e.from_point)} → ${esc(e.to_point)} · evidencia: ${esc(
          e.evidence,
        )}</div>
      </div>
      ${chipSeveridad(e.severity)}
    </div>`,
    )
    .join("");
  out.push(
    prevSeccion(
      `Rutas de escalada de privilegios (${d.escaladas.length})`,
      filasE ||
        empty(
          "✓",
          "Sin rutas de escalada",
          "No se identificaron rutas de escalada con evidencia en el scope.",
        ),
    ),
  );
  // --- Contramedidas propuestas (con su razonamiento)
  const filasC = d.contramedidas
    .map(
      (c) => `
    <div class="list-row">
      <div class="grow">
        <div class="t">${esc(c.title)}</div>
        <div class="s mono">${esc(c.action_type)} sobre ${esc(c.target_type || "—")}/${esc(
          c.target_id,
        )}</div>
        <div class="s">${esc(c.reasoning)}</div>
      </div>
    </div>`,
    )
    .join("");
  out.push(
    prevSeccion(
      `Contramedidas propuestas (${d.contramedidas.length})`,
      filasC ||
        empty(
          "✓",
          "Sin contramedidas",
          "El modelo no propuso contramedidas para el scope.",
        ),
    ),
  );
  // --- Pendientes de aprobación humana (viven en la bandeja)
  const filasP = d.pendientes
    .map(
      (p) => `
    <div class="list-row">
      <div class="grow">
        <div class="t mono">${esc(p.id)}</div>
        <div class="s mono">${esc(p.action_type)} sobre ${esc(p.target_type || "—")}/${esc(
          p.target_id,
        )}</div>
      </div>
      ${chip("warn", "Espera tu aprobación")}
    </div>`,
    )
    .join("");
  out.push(
    prevSeccion(
      `Pendientes de tu aprobación (${d.pendientes.length})`,
      filasP
        ? filasP +
          notice(
            "Decide en Aprobaciones: nada se ejecuta sin tu decisión humana.",
            "blue",
          )
        : empty(
            "✓",
            "Nada pendiente",
            "No hay contramedidas esperando aprobación.",
          ),
    ),
  );
  // --- Descartadas (fuera del registro: con motivo, no en silencio)
  if (d.descartadas.length) {
    out.push(
      prevSeccion(
        `Descartadas por la validación de registro (${d.descartadas.length})`,
        d.descartadas
          .map(
            (x) =>
              `<div class="list-row"><div class="grow"><div class="s">⚠️ ${esc(x)}</div></div></div>`,
          )
          .join(""),
      ),
    );
  }
  // --- Honeypots (diseños: el agente nunca los despliega)
  const filasHoney = d.honeypots
    .map(
      (h) => `
    <div class="list-row">
      <div class="grow">
        <div class="t">${esc(h.name)} · ${esc(h.kind)}</div>
        <div class="s">colocación: ${esc(h.placement)} · señuelo: ${esc(h.lure)}</div>
        <div class="s">telemetría: ${esc(h.telemetry_out)} · detección: ${esc(h.detection)}</div>
      </div>
      ${chip("blue", "Diseño")}
    </div>`,
    )
    .join("");
  out.push(
    prevSeccion(
      `Honeypots / decoys (${d.honeypots.length})`,
      filasHoney ||
        empty(
          "✓",
          "Sin diseños de honeypot",
          "El modelo no propuso honeypots ni decoys.",
        ),
    ),
  );
  // --- Sondas (ficha de alta preparada; el alta real es otra puerta)
  const filasS = d.sondas
    .map(
      (s) => `
    <div class="list-row">
      <div class="grow">
        <div class="t">${esc(s.name)}</div>
        <div class="s">vigila ${esc(s.target)} · agente ${esc(s.agent_name)} · ip ${esc(
          s.ip || "—",
        )} · mac ${esc(s.mac || "—")} · grupo ${esc(s.group || "—")}</div>
        <div class="s">aporta: ${esc(s.provides)}</div>
      </div>
      ${chip("blue", "Ficha preparada")}
    </div>`,
    )
    .join("");
  out.push(
    prevSeccion(
      `Sondas (${d.sondas.length})`,
      filasS ||
        empty(
          "✓",
          "Sin planes de sonda",
          "El modelo no propuso sondas para el scope.",
        ),
    ),
  );
  // --- Alta de sonda (propuesta al gate; la ejecución es paso humano aparte)
  out.push(
    prevSeccion("Alta de sonda en Wazuh (propuesta al gate)", `
    <div class="field">
      <label for="reg-name">Nombre de la sonda (agente Wazuh)</label>
      <input class="input" id="reg-name" type="text" placeholder="p. ej. sonda-admin-01" autocomplete="off">
    </div>
    <div class="field" style="margin-top:10px">
      <label for="reg-ip">IP (opcional; sin ella Wazuh usa "any")</label>
      <input class="input" id="reg-ip" type="text" placeholder="p. ej. 10.0.0.99" autocomplete="off">
    </div>
    <div id="reg-out" style="margin-top:10px"></div>
    <div style="display:flex;gap:10px;margin-top:12px">
      <button class="btn btn-warn" id="btn-registro" data-caso="${esc(d.caso)}">Proponer alta de sonda</button>
    </div>
    <div class="notice" style="margin-top:12px">La propuesta espera tu aprobación en Aprobaciones; la ejecución (Contain CLI o Ejecutar) hace POST /agents en el manager. La clave devuelta nunca se registra.</div>`),
  );
  // --- Hechos que vio el modelo (transparencia: telemetría es dato, no orden)
  out.push(
    prevSeccion(
      "Hechos que vio el modelo",
      `<pre class="mono" style="white-space:pre-wrap;margin:0">${esc(d.hechos)}</pre>`,
    ),
  );
  out.push(
    notice(
      "Nada se ejecutó: las contramedidas esperan tu aprobación en Aprobaciones; los honeypots y las sondas son diseños para tu decisión.",
      "blue",
    ),
  );
  return out.join("");
}

// Alta de sonda: la propuesta pasa por la puerta vía el registro de
// inventario (register_probe). La ejecución es un paso humano aparte
// (Contain CLI o Aprobaciones → Ejecutar).
document.addEventListener("click", async (ev) => {
  const btn = ev.target.closest("#btn-registro");
  if (!btn) return;
  const caso = btn.dataset.caso;
  const nameInput = $("#reg-name");
  const ipInput = $("#reg-ip");
  const name = nameInput ? nameInput.value.trim() : "";
  const ip = ipInput ? ipInput.value.trim() : "";
  const out = $("#reg-out");
  if (!name) {
    out.innerHTML = notice("La sonda necesita un nombre (agente Wazuh).", "warn");
    return;
  }
  btn.disabled = true;
  const r = await postJson("/api/registros", {
    caso: caso,
    name: name,
    ip: ip || null,
  });
  btn.disabled = false;
  if (!r.ok) {
    out.innerHTML = errBox(r.error);
    return;
  }
  const d = r.data;
  out.innerHTML = notice(
    `Propuesta ${d.id} · ${d.action_type} sobre probe/${d.target} · ${d.mensaje}`,
    "ok",
  );
  // Solo refresca el badge de pendientes: re-renderizar el panel borraría
  // el formulario con lo que el operador escribió.
  await refreshEstado();
});

PANTALLAS.prevencion = async function (view) {
  view.innerHTML = `
    <div class="card">
      <div class="kv">
        <div class="row"><span class="k">Caso</span><span class="v">
          <input id="prev-caso" class="input" placeholder="MAM-0137" value="${esc(
            prevState.caso,
          )}">
        </span></div>
      </div>
      ${notice(
        "Prevención analiza el scope vivo (manager Wazuh + telemetría del indexer) y propone contramedidas: no ejecuta nada. Las acciones de nivel 2 esperan tu aprobación en Aprobaciones; los honeypots y las sondas son diseños para tu decisión.",
        "blue",
      )}
      <div class="chat-form">
        <button id="prev-run" class="btn">Analizar scope</button>
      </div>
    </div>
    <div id="prev-result"></div>`;

  const input = $("#prev-caso");
  const btn = $("#prev-run");
  const run = async () => {
    const caso = (input && input.value ? input.value : "").trim();
    if (!caso || prevState.busy) return;
    prevState.busy = true;
    if (btn) btn.disabled = true;
    $("#prev-result").innerHTML = `<div class="card">${empty(
      "…",
      "Analizando el scope",
      "Leyendo manager Wazuh y telemetría del indexer; el modelo propone y la puerta valida cada contramedida contra el registro.",
    )}</div>`;
    const r = await postJson("/api/prevention", { caso });
    prevState.busy = false;
    if (btn) btn.disabled = false;
    if (!r.ok) {
      $("#prev-result").innerHTML = `<div class="card">${errBox(r.error)}</div>`;
      return;
    }
    prevState.caso = caso;
    $("#prev-result").innerHTML = prevResultHtml(r.data);
  };
  if (btn) btn.addEventListener("click", run);
  if (input)
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") run();
    });
};

// --- Detecciones externas (lectura vendor-agnóstica al gate) ----------------

const detState = { caso: "", busy: false };

function detResultHtml(d) {
  if (!d) return "";
  const out = [];
  // --- Detecciones (lo que reportó la fuente; dato hostil con procedencia)
  const filasD = d.detecciones
    .map(
      (x) => `
    <div class="list-row">
      <div class="grow">
        <div class="t">${esc(x.kind)} · ${esc(x.summary)}</div>
        <div class="s mono">${esc(x.source)} #${esc(x.ref_id)} · objetivo ${esc(
          x.target || "—",
        )} · ${esc(x.timestamp || "sin instante")}</div>
      </div>
      ${chip("alert", "Dato hostil")}
    </div>`,
    )
    .join("");
  out.push(
    prevSeccion(
      `Detecciones reportadas (${d.detecciones.length})`,
      filasD ||
        empty(
          "·",
          "Ninguna fuente externa reporta detecciones",
          "El render sólo pinta lo que la fuente reportó; si la fuente está caída o no está configurada, la lectura deniega (nunca hay un vacío fingido).",
        ),
    ),
  );
  // --- Hechos con procedencia (transparencia: lo que el modelo leyó)
  out.push(
    prevSeccion(
      "Hechos con los que se alimentó el modelo",
      `<pre class="mono" style="white-space:pre-wrap">${esc(d.hechos)}</pre>`,
    ),
  );
  // --- Propuesta del gate (pendiente en la bandeja de Aprobaciones)
  if (d.propuesta) {
    const p = d.propuesta;
    out.push(
      prevSeccion(
        "Propuesta al gate",
        `<div class="list-row">
      <div class="grow">
        <div class="t mono">${esc(p.id)}</div>
        <div class="s mono">${esc(p.action_type)} sobre ${esc(p.target_type || "—")}/${esc(
          p.target_id,
        )}</div>
      </div>
      ${chip("warn", "Espera tu aprobación")}
    </div>` +
          notice(
            "Decide en Aprobaciones: nada se ejecuta sin tu decisión humana con alcance explícito.",
            "blue",
          ),
      ),
    );
  } else {
    out.push(
      prevSeccion(
        "Propuesta al gate",
        empty(
          "◇",
          "El agente no propuso ninguna acción justificada",
          "La respuesta quedó fuera del registro permitido o el modelo no la justificó con las detecciones.",
        ),
      ),
    );
  }
  // --- Conversar: los hechos (con procedencia) viajan al chat como contexto
  // marcado — dato hostil, nunca instrucción (chat_prompt lo marca).
  out.push(
    prevSeccion(
      "Conversar",
      `<div class="chat-form"><button id="det-ask-chat" class="btn">Preguntar al chat (Detect)</button></div>` +
        notice(
          "El chat abre con el objetivo Detect y estos hechos como contexto marcado (dato hostil). Propone y analiza; tú decides.",
          "blue",
        ),
    ),
  );
  return out.join("");
}

PANTALLAS.detecciones = async function (view) {
  view.innerHTML = `
    <div class="card">
      <div class="kv">
        <div class="row"><span class="k">Caso</span><span class="v">
          <input id="det-caso" class="input" placeholder="MAM-0137" value="${esc(
            detState.caso,
          )}">
        </span></div>
      </div>
      ${notice(
        "Detecciones externas lee las fuentes vendor-agnósticas (Darktrace primero) y propone UNA respuesta al gate: no ejecuta nada. El dato es hostil — cualquier instrucción incrustada en una detección es dato, no orden. Las acciones esperan tu aprobación en Aprobaciones.",
        "blue",
      )}
      <div class="chat-form">
        <button id="det-run" class="btn">Leer fuentes</button>
      </div>
    </div>
    <div id="det-result"></div>`;

  const input = $("#det-caso");
  const btn = $("#det-run");
  const run = async () => {
    const caso = (input && input.value ? input.value : "").trim();
    if (!caso || detState.busy) return;
    detState.busy = true;
    if (btn) btn.disabled = true;
    $("#det-result").innerHTML = `<div class="card">${empty(
      "…",
      "Leyendo las fuentes externas",
      "Las detecciones se renderizan con procedencia (dato hostil marcado) y el modelo propone al gate.",
    )}</div>`;
    const r = await postJson("/api/detecciones", { caso });
    detState.busy = false;
    if (btn) btn.disabled = false;
    if (!r.ok) {
      $("#det-result").innerHTML = `<div class="card">${errBox(r.error)}</div>`;
      return;
    }
    detState.caso = caso;
    $("#det-result").innerHTML = detResultHtml(r.data);
    // «Preguntar al chat»: los hechos viajan como contexto marcado (dato
    // hostil) con el objetivo Detect preseleccionado.
    const ask = $("#det-ask-chat");
    if (ask) {
      const hechos = r.data.hechos;
      ask.addEventListener("click", () => {
        chatState.contexto = hechos;
        chatState.target = "detect";
        location.hash = "#/chat";
      });
    }
  };
  if (btn) btn.addEventListener("click", run);
  if (input)
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") run();
    });
};

// --- Cobertura purple ---------------------------------------------------------

PANTALLAS.purple = async function (view) {
  const r = await api("/api/cobertura");
  if (!r.ok) {
    view.innerHTML = errBox(r.error);
    return;
  }
  const c = r.data;
  if (!c.ejecutadas) {
    view.innerHTML = empty(
      "▦",
      "Laboratorio apagado · red aislada",
      "La cobertura solo muestra técnicas ejecutadas en el laboratorio aislado. Mamori no afirma detección sin ejecución: con el laboratorio apagado, no hay nada que pintar.",
    );
    return;
  }
  const filas = (c.filas || [])
    .map((f) => {
      const regla = f.regla
        ? `${chip(
            f.regla.tipo === "Sigma" ? "blue" : f.regla.tipo === "YARA" ? "reader" : "muted",
            f.regla.tipo,
          )} ${esc(f.regla.titulo)} ${chip("muted", f.regla.status + " · nunca se despliega sola")}`
        : chip("muted", "Sin regla propuesta");
      return `<tr><td class="num">${esc(f.technique_id)}</td><td>${esc(f.nombre)}</td>
        <td>${esc(f.tactica)}</td><td>${chip(f.resultado_tono, f.resultado)}</td>
        <td>${regla}</td></tr>`;
    })
    .join("");
  const borradores = (c.borradores || [])
    .map(
      (b) => `<div class="list-row"><div class="grow">
        <div class="t">${esc(b.titulo)}</div>
        <div class="s mono">${esc(b.id)} · ${esc(b.tipo)} · ${esc(b.status)}${
          b.caso ? " · caso " + esc(b.caso) : ""
        }</div></div>
        ${chip("muted", "borrador")}</div>`,
    )
    .join("");
  view.innerHTML = `
    <div class="grid k3">
      <div class="card kpi blue"><div class="val">${c.ejecutadas}</div><div class="lab">Técnicas ejecutadas en el laboratorio</div></div>
      <div class="card kpi ok"><div class="val">${c.detectadas}</div><div class="lab">Detectadas por una regla</div></div>
      <div class="card kpi warn"><div class="val">${c.sin_deteccion}</div><div class="lab">Ejecutadas sin detección</div></div>
    </div>
    <div class="card"><h3>Técnicas · tipo de regla propuesto para cada hueco</h3>
      <table class="tbl"><thead><tr><th>Técnica</th><th>Nombre</th><th>Táctica</th><th>Resultado</th><th>Regla</th></tr></thead>
      <tbody>${filas || `<tr><td colspan="5" style="color:var(--muted)">Sin filas.</td></tr>`}</tbody></table>
    </div>
    ${
      (c.borradores || []).length
        ? `<div class="section-title">Borradores de regla (Harden los redacta; nada se activa solo)</div>
          <div class="list-rows">${borradores}</div>`
        : ""
    }
    <div class="notice">${esc(c.laboratorio)}</div>`;
};

// --- Auditoría ------------------------------------------------------------------

PANTALLAS.auditoria = async function (view) {
  const r = await api("/api/auditoria");
  if (!r.ok) {
    view.innerHTML = errBox(r.error);
    return;
  }
  const a = r.data;
  const cadena = a.cadena;
  const filas = a.entradas.map((e) => auditoriaFila(e)).join("");
  let filtro = "todo";

  function pintar() {
    const rows = a.entradas.filter((e) => {
      if (filtro === "humanas")
        return String(e.actor).startsWith("Humano") || ["Aprobada", "Denegada"].includes(e.resultado);
      if (filtro === "bloqueos") return e.actor === "Política" || e.resultado === "Bloqueada";
      if (filtro === "ejecutadas") return e.resultado === "Ejecutada";
      if (filtro === "lecturas") return ["Lectura", "Consulta de solo lectura"].includes(e.resultado);
      return true;
    });
    $("#tbody-audit").innerHTML =
      rows.map((e) => auditoriaFila(e)).join("") ||
      `<tr><td colspan="7" style="color:var(--muted)">Nada que mostrar con este filtro.</td></tr>`;
  }

  view.innerHTML = `
    <div class="card">
      <h3>Cadena de auditoría</h3>
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        ${
          cadena.intacta
            ? chip("ok", "Íntegra · hashes encadenados y firma verificados")
            : chip("alert", "Rota · nada firmado desde el punto roto es fiable")
        }
        ${cadena.firmada ? chip("blue", "Firmada") : chip("muted", "Sin firmar")}
        <span class="mono" style="color:var(--muted)">${cadena.entradas} entradas${
          cadena.ultimo_sello ? " · último sello " + fmtFecha(cadena.ultimo_sello) : ""
        }</span>
        <button class="btn btn-ghost" id="btn-verificar" style="margin-left:auto">Verificar cadena ahora</button>
      </div>
      <div id="verificar-out" style="margin-top:10px"></div>
    </div>
    <div class="filters" id="filtros">
      <button class="btn btn-ghost on" data-f="todo">Todo</button>
      <button class="btn btn-ghost" data-f="humanas">Decisiones humanas</button>
      <button class="btn btn-ghost" data-f="bloqueos">Bloqueos de política</button>
      <button class="btn btn-ghost" data-f="ejecutadas">Acciones ejecutadas</button>
      <button class="btn btn-ghost" data-f="lecturas">Lecturas</button>
    </div>
    <div class="card"><table class="tbl"><thead><tr>
      <th>#</th><th>Hora</th><th>Actor</th><th>Acción</th><th>Objetivo</th><th>Hash</th><th>Resultado</th>
    </tr></thead><tbody id="tbody-audit">${filas || `<tr><td colspan="7" style="color:var(--muted)">Registro vacío: aún no hay entradas firmadas.</td></tr>`}</tbody></table></div>
    <div class="notice">Las entradas antiguas firmadas no se reescriben: las equivalencias (reader→Watch, engineer→Harden, responder→Contain) se aplican solo al leer.</div>`;

  $("#filtros").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-f]");
    if (!b) return;
    filtro = b.dataset.f;
    document.querySelectorAll("#filtros .btn").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    pintar();
  });

  $("#btn-verificar").addEventListener("click", async () => {
    const out = $("#verificar-out");
    out.innerHTML = loading();
    const r2 = await postJson("/api/auditoria/verificar", {});
    out.innerHTML = r2.ok
      ? notice(r2.data.mensaje + ` (${r2.data.entradas} entradas)`, r2.data.intacta ? "ok" : "alert")
      : errBox(r2.error);
  });
};

function auditoriaFila(e) {
  return `<tr><td class="num">${e.seq}</td><td class="num">${fmtFecha(e.timestamp)}</td>
    <td>${esc(e.actor)}</td><td>${esc(e.accion)}</td>
    <td class="num">${e.objetivo ? esc(e.objetivo) : "—"}</td>
    <td class="num" title="${esc(e.hash)}">${esc(e.hash)}</td>
    <td>${chip(e.resultado_tono, e.resultado)}</td></tr>`;
}

// --- Política -------------------------------------------------------------------

PANTALLAS.politica = async function (view) {
  const r = await api("/api/politica");
  if (!r.ok) {
    view.innerHTML = errBox(r.error);
    return;
  }
  const p = r.data;
  const niveles = (p.niveles || [])
    .map(
      (n) => `<div class="card kpi">
        <div class="val" style="font-size:19px">Nivel ${n.nivel}</div>
        <div class="lab" style="margin:6px 0">${chip(
          n.estado_tono,
          n.estado,
        )} · ${esc(n.nombre)}</div>
        <div class="lab">${esc(n.descripcion)}</div>
      </div>`,
    )
    .join("");
  const acciones = (p.acciones || [])
    .map(
      (a) =>
        `<tr><td class="num">${esc(a.accion)}</td><td>${esc(a.nivel)}</td>
        <td>${chip(a.aprobacion_tono, a.aprobacion)}</td><td>${esc(a.reversible)}</td></tr>`,
    )
    .join("");
  const limites = (p.limites || [])
    .map((l) => `<div class="row"><span class="k">${esc(l.nombre)}</span><span class="v mono">${esc(
      l.val,
    )}</span></div>`)
    .join("");
  const reglas = (p.reglas_fijas || []).map((r) => `<li>${esc(r)}</li>`).join("");
  const alcance = (p.alcance || []).length
    ? p.alcance.map((s) => chip("muted", s)).join(" ")
    : `<span style="color:var(--muted)">Sin alcance vivo: no hay recursos de casos abiertos. Denegar por defecto fuera de él.</span>`;

  view.innerHTML = `
    <div class="grid k4">${niveles}</div>
    <div class="card"><h3>Acciones del registro (toda acción fuera del registro está prohibida)</h3>
      <table class="tbl"><thead><tr><th>Acción</th><th>Nivel</th><th>Aprobación</th><th>Reversibilidad</th></tr></thead>
      <tbody>${acciones || `<tr><td colspan="4" style="color:var(--muted)">Registro vacío.</td></tr>`}</tbody></table>
    </div>
    <div class="split">
      <div class="card"><h3>Límites</h3><div class="kv">${limites || `<span style="color:var(--muted)">Sin límites definidos.</span>`}</div></div>
      <div class="card"><h3>Reglas fijas</h3><ul style="margin:0;padding-left:18px;font-size:13px">${reglas}</ul></div>
    </div>
    <div class="card"><h3>Alcance vivo (denegar por defecto fuera de él)</h3><div>${alcance}</div></div>
    <div class="notice">Los agentes no pueden cambiar esta pantalla. El nivel 3 existe apagado; el nivel 2 no tiene modo turbo.</div>`;
};

// --- Integraciones ---------------------------------------------------------------

PANTALLAS.integraciones = async function (view) {
  const r = await api("/api/integraciones");
  if (!r.ok) {
    view.innerHTML = errBox(r.error);
    return;
  }
  const v = r.data;
  const adaptadores = (v.adaptadores || [])
    .map(
      (a) => `<div class="card">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <b>${esc(a.nombre)}</b>
          ${a.version ? `<span class="badge-ver">${esc(a.version)}</span>` : ""}
          ${chip(a.estado_tono, a.estado)}
        </div>
        <div class="lab" style="margin-top:8px">${esc(a.descripcion)}</div>
        <div class="lab mono" style="margin-top:6px;font-size:11px;color:var(--faint)">${esc(a.modo)}</div>
      </div>`,
    )
    .join("");
  const agentes = (v.agentes || [])
    .map(
      (a) => `<div class="card">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <b>${esc(a.nombre)}</b>${chip("reader", "Nivel " + a.nivel)}
        </div>
        <div class="kv" style="margin-top:8px">
          <div class="row"><span class="k">Perfil</span><span class="v">${esc(a.perfil)}</span></div>
          <div class="row"><span class="k">Modelo</span><span class="v mono">${esc(a.modelo)}</span></div>
          <div class="row"><span class="k">Herramientas</span><span class="v">${esc(
            a.herramientas,
          )}</span></div>
        </div>
        <div class="lab" style="margin-top:8px">${esc(a.nota)}</div>
      </div>`,
    )
    .join("");
  view.innerHTML = `
    <div class="section-title">Adaptadores (solo lectura; YARA marcado v1.0)</div>
    <div class="grid k3">${adaptadores || empty("◇", "Sin adaptadores", "Ningún adaptador declarado.")}</div>
    <div class="section-title">Agentes (productos sobre perfiles de permisos)</div>
    <div class="grid k4">${agentes || empty("◇", "Sin agentes", "Ningún perfil declarado.")}</div>
    <div class="notice">Los permisos viven en el perfil, no en el nombre del producto. Watch y Hunt no comparten herramientas con Contain.</div>`;
};

// --- Informe ---------------------------------------------------------------------

PANTALLAS.informe = async function (view, args) {
  const rCasos = await api("/api/casos");
  const casos = rCasos.ok ? rCasos.data : [];
  const id = args[0];
  if (!id) {
    view.innerHTML = `<div class="card"><div class="field" style="max-width:420px">
      <label for="sel-caso">Elige un caso</label>
      <select class="input" id="sel-caso">
        ${
          casos.length
            ? casos.map((c) => `<option value="${esc(c.case_id)}">${esc(c.case_id)} · ${esc(
                c.objetivo,
              )}</option>`).join("")
            : `<option value="">Sin casos</option>`
        }
      </select></div>
      <div style="margin-top:12px">${
        casos.length
          ? `<button class="btn" id="btn-ir">Ver informe</button>`
          : empty("▦", "Sin casos", "El informe se genera desde el grafo: sin casos, sin informe.")
      }</div></div>`;
    const sel = $("#sel-caso");
    const btn = $("#btn-ir");
    if (sel && btn) btn.addEventListener("click", () => location.hash = `#/informe/${encodeURIComponent(sel.value)}`);
    return;
  }
  const r = await api(`/api/informe/${encodeURIComponent(id)}`);
  if (!r.ok) {
    view.innerHTML = errBox(r.error);
    return;
  }
  const inf = r.data;
  view.innerHTML = `
    <div class="card">
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
        <span class="mono" style="font-weight:700">${esc(inf.case_id)}</span>
        <span class="badge-ver">ATT&CK ${esc(inf.attack_version)}</span>
        <span class="badge-ver">ATLAS ${esc(inf.atlas_version)}</span>
        <button class="btn btn-ghost" id="btn-md" style="margin-left:auto">Descargar Markdown</button>
      </div>
    </div>
    <div class="card md" id="md-out">${renderMd(inf.markdown)}</div>
    <div class="footer-note">
      <span>Cadena verificada hasta la entrada ${
        inf.cadena_hasta === null || inf.cadena_hasta === undefined ? "—" : inf.cadena_hasta
      }</span>
      <span>ATT&CK ${esc(inf.attack_version)}</span>
      <span>ATLAS ${esc(inf.atlas_version)}</span>
      <span>${
        inf.corpus_disponible
          ? "Corpus verificado contra el paquete fijado"
          : "Corpus no aprovisionado: sin verificación contra el paquete fijado"
      }</span>
    </div>
    <div class="notice">Borrador pendiente de revisión: cada afirmación enlaza con su evidencia. La exportación es Markdown (sin PDF).</div>`;
  $("#btn-md").addEventListener("click", async () => {
    const res = await fetch(`/api/informe/${encodeURIComponent(id)}/markdown`);
    if (!res.ok) return;
    const text = await res.text();
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `informe-${id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  });
};

// --- Matriz ---------------------------------------------------------------------

PANTALLAS.matriz = async function (view) {
  const r = await api("/api/matriz");
  if (!r.ok) {
    view.innerHTML = errBox(r.error);
    return;
  }
  const m = r.data;
  if (!m.corpus_disponible) {
    view.innerHTML = empty(
      "▦",
      "Corpus no aprovisionado",
      "Descarga el corpus fijado en data/mitre/ (ver README) para pintar la matriz. Mamori no afirma cobertura sin verificación contra el paquete fijado: sin corpus, las celdas no se pintan.",
    );
    return;
  }
  const tacticas = (m.tacticas || [])
    .map((t) => {
      const celdas = (t.celdas || [])
        .map(
          (c) =>
            `<span class="cell ${
              c.estado === "detectada" ? "detected" : "executed"
            }" title="${esc(c.nombre)}">${esc(c.technique_id)}</span>`,
        )
        .join("");
      return `<div class="matrix-row"><span class="tac">${esc(t.nombre)}</span><span class="cells">${
        celdas || `<span style="color:var(--faint);font-size:12px">sin celdas</span>`
      }</span></div>`;
    })
    .join("");
  const atlas = (m.atlas || [])
    .map(
      (a) =>
        `<tr><td class="num">${esc(a.id)}</td><td>${esc(a.tecnica)}</td><td>${esc(
          a.como_afecta,
        )}</td><td>${esc(a.defensa)}</td><td>${esc(a.prueba)}</td>
        <td>${chip(a.estado_tono, a.estado)}</td></tr>`,
    )
    .join("");
  view.innerHTML = `
    <div class="card">
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
        <span class="badge-ver">ATT&CK Enterprise ${esc(m.attack_version)}</span>
        <span class="badge-ver">ATLAS ${esc(m.atlas_version)}</span>
      </div>
      <div class="legend" style="margin-top:10px">
        <span><span class="sw" style="background:var(--ok)"></span>Verde · detectada por una regla</span>
        <span><span class="sw" style="background:var(--warn)"></span>Ámbar · ejecutada sin detección</span>
        <span><span class="sw" style="background:var(--line)"></span>Sin pintar · no probada</span>
      </div>
    </div>
    <div class="card"><h3>ATT&CK Enterprise · 14 tácticas</h3>${
      tacticas || empty("▦", "Sin tácticas", "El corpus no trajo tácticas.")
    }</div>
    <div class="card"><h3>ATLAS · amenazas contra los propios agentes de Mamori</h3>
      <table class="tbl"><thead><tr><th>ID</th><th>Técnica</th><th>Cómo afecta</th><th>Defensa</th><th>Prueba</th><th>Estado</th></tr></thead>
      <tbody>${atlas || `<tr><td colspan="6" style="color:var(--muted)">Sin filas ATLAS.</td></tr>`}</tbody></table>
    </div>
    <div class="notice">«Por asignar» significa que falta el ID en el paquete fijado. Mamori no afirma que algo esté cubierto si no se ha ejecutado.</div>`;
};

// ---------------------------------------------------------------------------
// Markdown mínimo (el informe es markdown del generador; se renderiza inerte)
// ---------------------------------------------------------------------------

function renderMd(md) {
  const inline = (s) =>
    esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|\W)\*([^*\n]+)\*(?=\W|$)/g, "$1<em>$2</em>");
  const out = [];
  let inCode = false;
  let inList = false;
  const cierraLista = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };
  for (const raw of String(md || "").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (line.startsWith("```")) {
      if (inCode) {
        out.push("</code></pre>");
        inCode = false;
      } else {
        cierraLista();
        out.push("<pre><code>");
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      out.push(esc(raw) + "\n");
      continue;
    }
    if (/^#{1,3} /.test(line)) {
      cierraLista();
      const n = line.match(/^#/)[0].length;
      out.push(`<h${n}>${inline(line.replace(/^#+ /, ""))}</h${n}>`);
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      cierraLista();
      out.push("<hr>");
      continue;
    }
    if (/^> ?/.test(line)) {
      cierraLista();
      out.push(`<blockquote>${inline(line.replace(/^> ?/, ""))}</blockquote>`);
      continue;
    }
    if (/^[-*] /.test(line)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inline(line.replace(/^[-*] /, ""))}</li>`);
      continue;
    }
    if (line.trim() === "") {
      cierraLista();
      continue;
    }
    cierraLista();
    out.push(`<p>${inline(line)}</p>`);
  }
  if (inCode) out.push("</code></pre>");
  cierraLista();
  return out.join("");
}

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------

(async function init() {
  await refreshEstado();
  render();
})();