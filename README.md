# Mamori Keppan (血判) — versión Blood

Framework defensivo multiagente con separación estricta entre lectura y acción.

El keppan era el sello de sangre con el que se firmaba un juramento: encaja con
el registro de auditoría firmado y encadenado, que es el corazón de Mamori. El
nombre es el guiño — **la marca no se pinta de rojo ni de sakura-alerta**: se
mantiene el azul de la identidad v2, y el rojo queda reservado a las alertas y
al adversario.

Este repo es la **versión Blood** (línea viva, **experimental** hasta que Blood
audite `std.crypto` aguas arriba: [`docs/crypto-review.md`](docs/crypto-review.md)).
La versión Python (referencia v1.0.0, con el script ejecutable `mamori`) es
el espejo vivo de esta línea: recibe los mismos cambios que Blood — excepto
la web, el entrypoint binario y los docs, exclusivos de esta línea —; vive en
su propio repo (`mamori`). Las mejoras de Blood frente a Python están
documentadas en [`docs/blood-vs-python.md`](docs/blood-vs-python.md).

## Principios

- La telemetría es un dato hostil
- Solo lectura por defecto
- Toda acción exige aprobación humana
- Agnóstico del modelo (Ollama, OpenAI-compatible, Anthropic)
- Todo verificable: cada afirmación enlaza a evidencia

## Arquitectura

Tres tipos de agente y solo uno llega a adaptadores de acción, siempre tras aprobación humana:

- **Analista**: fija objetivo y alcance
- **Orquestador/Planificador**: descompone en tareas
- **Grafo del caso**: memoria compartida con procedencia
- **Agente lector** (nivel 0): triaje y hunting, sin acciones
- **Agente de detecciones** (nivel 1): borradores de reglas
- **Agente de respuesta** (nivel 2): aislamiento, bloqueo, reverción con aprobación

## Instalación

Requiere el toolchain de Blood (0.0.26 o posterior). Verificación y arranque:

```bash
blood check        # chequeo de tipos de todo el árbol
blood test         # suite completa (con caché incremental)
blood lint         # avisos estáticos (incluye unwired_export)
blood run mamori.web.main   # interfaz web local + API viva
blood run mamori.cli.main -- <comando>   # CLI (superficie en docs/cli.md)
```

## Uso básico (v0.1 — triaje de Wazuh)

El comando vive como biblioteca testeada: `cmd_triage` con su struct de
argumentos (`src/mamori/cli/cli.blood`), verificada por `blood test`. El
entrypoint binario (`src/mamori/cli/bin.blood`) parsea argv y lo despacha:

```bash
blood run mamori.cli.main -- triage --adapter wazuh --alert-id 123456 --model ollama
```

Produce un informe Markdown con cada afirmación enlazada a evidencia del grafo.

## Respuesta con aprobación (v0.4)

`cmd_respond` (biblioteca, testeada) con la aprobación humana por el servicio
`HumanPrompt` (capa `Tty` en producción, `Scripted` en tests). El comando de
shell de esta línea:

```bash
MAMORI_AUDIT_KEY=<clave> blood run mamori.cli.main -- respond --alert-id 123456 --scope 10.0.5.20
```

(El mismo comando con `mamori respond …` es de la versión de referencia
Python.)

El agente de respuesta **propone** una acción del registro explícito (solo
acciones reversibles); una persona la aprueba o deniega en terminal
interactiva; la ejecución exige nivel 2 activado explícitamente con
`--enable-response`. Cada decisión queda en el log de auditoría firmado
(HMAC-SHA256). El camino de ejecución de la CLI (`mamori contain` y
`mamori respond --enable-response`, vía el entrypoint binario) y la web
(ruta de ejecución) cablean la capa de producción: `WazuhManagerAdapter`
(contención vía active-response + alta/baja de sondas + despliegue de
honeypots) y `DarktraceAdapter` (respuestas NDR/EDR/XDR: Antigena y tags).
Sin configuración, las escrituras rehúsan tipadas — nunca se simula un
éxito (denegar por defecto); el comando AR de honeypots lo define el
manager (variantes Windows y Linux). EDR/firewall/identidad adicionales
son integración de la organización.

## Línea de comandos (v1.0)

Mamori es una herramienta **supervisada**: propone y una persona decide cada
acción de nivel 2. El nivel 3 existe, pero viene apagado. Documentación
completa en [`docs/cli.md`](docs/cli.md).

| Comando | Producto (perfil, nivel) | Qué hace |
|---------|--------------------------|----------|
| `mamori watch` | Watch (lector, 0) | Lee telemetría cruda y agrupa alertas en casos |
| `mamori hunt` | Hunt (lector, 0) | Investiga con consultas de solo lectura y acotadas |
| `mamori harden` | Harden (ingeniero, 1) | Redacta borradores Sigma desde hechos validados (`status: test`) |
| `mamori contain` | Contain (responsable, 2) | Ejecuta una acción ya aprobada, con su identificador |
| `mamori audit verify` | — | Verifica la cadena firmada (antiguas y nuevas verifican igual) |
| `mamori triage` | — (v0.1) | Triaje de alertas Wazuh con informe y evidencias |
| `mamori respond` | — (v0.4) | Propuesta de respuesta con aprobación humana |
| `mamori sign-plugin` | — (v1.0) | Firma manifiestos de plugins |
| `mamori prevent` | Prevention (prevención, propuestas) | Analiza el scope vivo, propone contramedidas al gate y diseña honeypots/sondas (nunca despliega) |
| `mamori detect` | — (responder) | Interpreta detecciones externas (Darktrace) y propone respuesta al gate |
| `mamori register-probe` | — (prevención) | Propone el alta de una sonda Wazuh (otra puerta) |
| `mamori deploy-honeypot` | — (prevención) | Propone el despliegue de un honeypot/decoy vía active-response (otra puerta) |
| `mamori chat` | — | REPL con un producto, las detecciones externas o el orquestador |

Los comandos son biblioteca (`cmd_*` con struct de argumentos, testeada con
`blood test`) y el wrapper binario (`src/mamori/cli/bin.blood`) parsea argv
(superficie argparse del original), monta el stack de producción (capas Live,
TTY y entorno) e imprime las líneas con el código de salida:
`blood run mamori.cli.main -- <comando> [flags]`. `hunt` usa la capa Live del
canal Velociraptor (el CLI oficial como subprocess; exige `MAMORI_VRL_CONFIG`:
sin ella, denegación tipada con código 1).

## Interfaz web (v1.0)

Mamori sirve una interfaz local (SPA estática) y una API JSON viva sobre el
mismo núcleo que la CLI, con bind a `127.0.0.1` (la interfaz nunca se expone
a la red sin una decisión explícita del operador):

```bash
blood run mamori.web.main
```

La web vive en esta versión (runtime de Blood). La versión Python es la
referencia del núcleo y la CLI: no incluye servidor web. Mejoras de Blood
frente a Python: [`docs/blood-vs-python.md`](docs/blood-vs-python.md).

**Experimental**: la criptografía y el TLS de la std de Blood son pre-alpha y
no están auditados (guía del toolchain), y la cadena de auditoría firma con
`std.crypto`. Revisión local y vectores de referencia:
[`docs/crypto-review.md`](docs/crypto-review.md). Hasta confirmación aguas
arriba, no exponer la interfaz y mantener la versión Python como referencia.

Variables de entorno (opcionales, con defaults sensatos):

| Variable | Default | Qué hace |
|----------|---------|----------|
| `MAMORI_DB` | `mamori.db` | Ruta del grafo JSONL (el mismo archivo que la CLI) |
| `MAMORI_AUDIT_KEY` | (sin firma) | Clave del log firmado (la misma de la CLI) |
| `MAMORI_PORT` | `8765` | Puerto local |
| `MAMORI_UI` | `./src/mamori/web/ui` | Directorio de la interfaz |

La web **aprueba y deniega** decisiones de nivel 2: identidad humana
obligatoria (ni modelos ni modos automáticos), decisión registrada en el log
firmado con la acción exacta y su hash. También **ejecuta**: la ruta de
acciones aprobadas (`POST /api/aprobaciones/{id}/ejecutar`) recomprueba
estado aprobado, alcance explícito y ritmo antes de despachar por la capa de
producción cableada del entorno (`WazuhManagerAdapter` + `DarktraceAdapter`),
y entrega los lados de efectos (notificación + SIEM) con advertencias tipadas
— sin configuración, la escritura rehúsa tipada (denegar por defecto). La CLI
ejecuta con `mamori contain` (el mismo camino con sus mismas garantías). La
interfaz no muestra comandos ni salidas de terminal; los comandos viven en la
CLI y en [`docs/cli.md`](docs/cli.md).

## Roadmap

| Versión | Estado | Contenido |
|---------|--------|----------|
| v0.1 | ✅ | Triaje de alertas Wazuh, informe con evidencias |
| v0.2 | ✅ | Hunting: adaptadores Velociraptor (gRPC+mTLS) y OpenSearch |
| v0.3 | ✅ | Detecciones: motor Sigma + agente de detecciones |
| v0.4 | ✅ | Respuesta con aprobación humana: registro explícito, log firmado |
| v0.5 | ✅ | Modo purple: emulación en laboratorio aislado + matriz de cobertura |
| v1.0 | ✅ | Versión estable: plugins firmados (HMAC-SHA256), guía de adaptadores, interfaz web local con API viva |
| Mamori Keppan (血判, este repo) | ✅ experimental | Puerto tipado de v1.0: errores tipados, toolchain en compilación, inyección de servicios, web viva con ruta de ejecución, detecciones externas (Darktrace), prevención (diseños) y despliegue de honeypots (active-response con aprobación humana), chat, capas Live, cableado de producción en CLI y web — [`docs/blood-vs-python.md`](docs/blood-vs-python.md) |

## Plugins firmados (v1.0)

Los adaptadores de terceros se distribuyen como plugins firmados: manifiesto
con el SHA-256 del código + firma HMAC-SHA256 sellada con la clave del
operador (`mamori sign-plugin`). El registro carga un plugin sólo tras
verificar firma y hash: denegar por defecto en cada paso y el código de un
plugin rechazado no se importa nunca. Ver `docs/writing-an-adapter.md`.

## Advertencia

Núcleo del framework estable (v1.0). Las acciones de nivel 2+ están
**desactivadas por defecto**: el entrypoint binario y la web cablean las
capas de producción desde el entorno (`WazuhManagerAdapter` para
contención, sondas y honeypots, `DarktraceAdapter` para respuestas
NDR/EDR/XDR; la web, con identidad humana obligatoria en su ruta de
ejecución): sin configuración, las escrituras rehúsan tipadas — nunca se
simula un éxito (denegar por defecto).
EDR/firewall/identidad adicionales son integración de la organización. El
modo purple solo funciona en laboratorio demostrado aislado. No se debe
conectar a producción sin revisión completa.

## Licencia

AGPL-3.0-or-later — ver LICENSE. Obliga a publicar las modificaciones aunque
el software se ofrezca como servicio (SaaS): las mejoras vuelven a la
comunidad.