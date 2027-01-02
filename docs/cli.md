# CLI de Mamori

Mamori es una herramienta **supervisada**: propone y una persona decide cada
acción de nivel 2. La CLI nunca ejecuta nada sin aprobación humana y el nivel
3 existe, pero viene apagado.

Convenciones de todos los comandos:

- `--database` fija el grafo del caso (JSONL append-only; aristas y auditoría
  derivan de él: `<db>.edges.jsonl` y `<db>.audit.jsonl`).
- `--scope` es el alcance explícito del caso: denegar por defecto. Sin
  alcance explícito no hay acción de nivel 2 posible.
- `MAMORI_AUDIT_KEY` (entorno) firma el log de auditoría con HMAC-SHA256. Sin
  ella el log queda encadenado pero sin firmar (aviso explícito).
- Salida: código 0 si el comando terminó; 1 si denegó o falló.

## Entrypoint binario

En esta línea (Blood) la CLI se invoca con el orquestador:

```bash
blood run mamori.cli.main -- <comando> [flags]
```

El entrypoint (`src/mamori/cli/bin.blood`) parsea argv con la superficie
argparse del original (defaults, `--flag=valor`, `--scope` multi-valor,
`--alert-id` repetible en watch, `--enable-response` booleano), monta el
stack de producción (capas Live + TTY + entorno) y despacha al `cmd_*`.
Los comandos de este documento se escriben como `mamori <comando>` por
brevedad: el prefijo real es `blood run mamori.cli.main --`.

Errores de uso (comando/flag desconocidos, obligatorios faltantes) imprimen
la ayuda y salen 1 — el contrato de salida es 0/1, no el exit 2 de argparse.
Los fallos tipados inesperados (E/S, log, modelo) se propagan: `blood run`
los surfacea como failure tipado y sale ≠ 0.

## Comandos de producto (v1.0)

Cuatro productos con nombre propio sobre tres perfiles de permisos. Los
permisos se definen por perfil, no por nombre de producto.

### `mamori watch` — leer telemetría cruda, agrupar alertas en casos

Perfil lector (nivel 0). Abre un caso y agrupa en él una o más alertas de
Wazuh; cada afirmación del informe enlaza a evidencia del grafo. Nunca toma
acciones.

```bash
mamori watch --alert-id 123456 --alert-id 123457 --scope 10.0.5.20
```

| Flag | Significado |
|------|-------------|
| `--alert-id` | ID de alerta Wazuh (repetible: todas se agrupan en un caso) |
| `--adapter` | Solo `wazuh` en v1.0 |
| `--wazuh-host/-user/-password` | Conexión al manager Wazuh |
| `--database` | Grafo del caso (default `mamori.db`) |
| `--output` | Directorio donde guardar el informe |
| `--scope` | Hosts/cuentas/redes en alcance |
| `--model` | `ollama` (default), `openai` o `anthropic` |

### `mamori hunt` — investigar y correlacionar (solo lectura)

Perfil lector (nivel 0). Ejecuta consultas Velociraptor (VQL) **de solo
lectura y acotadas**: la consulta debe pasar la guarda de solo lectura y
mencionar al menos un recurso del alcance explícito. Una consulta que puede
tocar el endpoint (hunt/collect/upload/exec/red, o sin alcance) **no se
ejecuta**: pasa a ser una acción de nivel 2 con aprobación.

```bash
mamori hunt --case case-123456 \
  --vql "SELECT * FROM os_info() WHERE os_hostname = 'ws-01'" \
  --scope ws-01
```

| Flag | Significado |
|------|-------------|
| `--case` | Caso en el que investiga (debe existir) |
| `--vql` | Consulta Velociraptor |
| `--scope` | Alcance explícito (hosts): la consulta debe mencionarlo |
| `--database` | Grafo del caso |

El hallazgo queda en el grafo con procedencia completa (agente `hunt`,
herramienta `velociraptor`, la consulta como evidencia) y un rastro en el log
firmado (`hunt_query`).

El canal Velociraptor (gRPC con mutual TLS) vive en el repo: la capa Live
porta el **CLI oficial de Velociraptor** como subprocess — el CLI trae gRPC y
los certificados; Blood no los trae. Se configura por entorno:

| Variable | Significado |
|----------|-------------|
| `MAMORI_VRL_CONFIG` | Config del cliente gRPC (CA, clave y certificado del cliente). Obligatoria: sin ella el canal no existe |
| `MAMORI_VRL_BIN` | Binario del CLI (default: `velociraptor` del PATH) |

Cada llamada es **una consulta**, de solo lectura y acotada en el tiempo
(`--timeout` del CLI); el resultado llega en JSONL (un objeto por línea) y se
parsea con disciplina: una línea ilegible es un error tipado (`BadResponse`),
nunca filas parciales fingidas. Sin config o sin binario, `hunt` deniega
tipado (código 1) — nunca un stream vacío que parezca «consulta sin
resultados».

### `mamori harden` — redactar propuestas y reglas en borrador

Perfil ingeniero (nivel 1). Redacta un borrador Sigma (YAML) a partir de los
hechos **ya validados** del caso (JSON con procedencia). Harden nunca recibe
el binario ni sus cadenas en crudo: lo que no pasa la guarda de hechos
validados no llega al modelo. El borrador sale `status: test` y queda en la
bandeja del grafo: **nada se despliega solo**; pasa a producción solo con tu
aprobación y revisión humana.

```bash
mamori harden --case case-123456
```

| Flag | Significado |
|------|-------------|
| `--case` | Caso del que redacta (debe existir y tener hechos validados) |
| `--database` | Grafo del caso |

### `mamori contain` — ejecutar una acción ya aprobada

Perfil responsable (nivel 2). Ejecuta una acción **ya aprobada**, solo con su
identificador: nunca texto libre. La puerta vuelve a comprobar estado
aprobado, alcance explícito y límite de ritmo antes de ejecutar. Contain no
cambia el estado de un caso a «contenido» por sí solo: ejecuta la acción
aprobada y deja el rastro en el registro de auditoría (agente `contain`,
perfil `responder`). El camino de ejecución cablea la capa de producción
desde el entorno (el entrypoint binario: `WazuhManagerAdapter`,
`DarktraceAdapter`); la web también la monta en su ruta de ejecución. Sin
configuración, las escrituras rehúsan tipadas — nunca se simula un éxito
(denegar por defecto).

```bash
mamori contain --proposal-id <id-de-la-accion> --scope host-01
```

| Flag | Significado |
|------|-------------|
| `--proposal-id` | Identificador de la acción aprobada (objeto del grafo) |
| `--audit-database` | Log firmado (default `audit.db`) |
| `--scope` | Alcance explícito: el objetivo de la acción debe estar dentro |
| `--database` | Grafo del caso |

Sin alcance explícito la puerta rehúsa (denegar por defecto). Una acción
pendiente o denegada se niega: solo se ejecutan aprobadas.

### `mamori audit verify` — verificar la cadena firmada

Verifica integridad y autenticidad de toda la cadena de auditoría: hashes
encadenados, payload re-canonicalizado y firma HMAC si la hay. Las entradas
antiguas (actores `reader`/`engineer`/`responder`) y las nuevas (agente +
perfil, esquema 2) verifican igual: **nada se reescribe**. Al leer, cada
entrada se muestra con su equivalencia de producto (`reader` → `watch` o
`hunt`, `engineer` → `harden`, `responder` → `contain`).

```bash
mamori audit verify --database mamori.db
mamori audit verify --audit audit.jsonl   # path directo del log
```

| Flag | Significado |
|------|-------------|
| `--database` | Grafo del caso (deriva el log: `<db>.audit.jsonl`) |
| `--audit` | Path directo del log (anula la derivación) |

Código 0 si la cadena es íntegra; 1 si está rota (entradas manipuladas o
corruptas).

## Comandos históricos

### `mamori triage` (v0.1)

Triaje de una alerta Wazuh: abre el caso, lee la telemetría con el agente
lector (nivel 0) y genera el informe con evidencias. Nunca ejecuta acciones
de respuesta.

```bash
mamori triage --alert-id 123456 --model ollama
```

### `mamori respond` (v0.4)

Propuesta de respuesta con aprobación humana interactiva: el agente de
respuesta **propone** una acción del registro explícito (solo reversibles),
una persona la aprueba o deniega en terminal (TTY obligatorio, identidad
humana; el modelo y los modos automáticos quedan excluidos como aprobadores).
La ejecución exige nivel 2 activado explícitamente con `--enable-response`.
Cada decisión queda en el log firmado.

```bash
MAMORI_AUDIT_KEY=<clave> mamori respond --alert-id 123456 --scope 10.0.5.20
```

### `mamori sign-plugin` (v1.0)

Firma el manifiesto de un plugin con la clave del operador
(`MAMORI_PLUGIN_KEY`): sello el SHA-256 del módulo y firma HMAC-SHA256. Sin
clave no se firma (denegar por defecto).

```bash
MAMORI_PLUGIN_KEY=<clave> mamori sign-plugin ./mi-plugin
```

## Comandos de prevención, detecciones y chat

Cinco comandos que ahora viven en las dos versiones (la referencia Python
los espeja — paridad completa): prevención, detecciones externas, alta de
sondas, despliegue de honeypots y chat.

### `mamori prevent` — análisis de scope y contramedidas al gate

Perfil prevención. Analiza el scope vivo (manager Wazuh + telemetría del
indexer), propone contramedidas al gate (nivel 1: propone, no ejecuta) y
devuelve diseños de honeypots y planes de sonda. Nunca despliega nada: los
honeypots y las sondas son artefactos para decisión humana; ejecutar
cualquier contramedida es un paso humano aparte (`contain`, con aprobación).

```bash
mamori prevent --case case-123456
```

| Flag | Significado |
|------|-------------|
| `--case` | Caso al que se cuelgan las propuestas (debe existir) |
| `--database` | Grafo del caso |
| `--model` | `ollama` (default), `openai` o `anthropic` |

### `mamori detect` — detecciones externas al gate

Lee las fuentes de detección externas (costura vendor-agnóstica: Darktrace
primero), renderiza los hechos con procedencia —dato hostil marcado como
tal— y propone UNA respuesta al gate (nivel 1). La respuesta puede ir
contra el panel externo (registro Darktrace: `darktrace_block_traffic`,
`darktrace_tag_device`/`darktrace_untag_device`). Nada se ejecuta: la
respuesta es un paso humano aparte (`contain`, con aprobación y alcance).

```bash
MAMORI_DARKTRACE_URL=... MAMORI_DARKTRACE_PUBLIC_TOKEN=... \
MAMORI_DARKTRACE_PRIVATE_TOKEN=... mamori detect --case case-123456
```

| Flag | Significado |
|------|-------------|
| `--case` | Caso al que se cuelga la propuesta (debe existir) |
| `--database` | Grafo del caso |
| `--model` | `ollama` (default), `openai` o `anthropic` |

Sin configuración (`MAMORI_DARKTRACE_*`) o con la fuente caída, deniega
tipado: nunca un listado vacío que parezca «sin detecciones».

### `mamori register-probe` — proponer el alta de una sonda

Propone el alta de una sonda (`register_probe`) en el registro de
inventario: la puerta valida y la propuesta queda pendiente de aprobación
humana. La ejecución es un paso humano aparte (`contain`): alta la sonda en
el manager Wazuh (POST /agents); la clave devuelta nunca se registra.

```bash
mamori register-probe --case case-123456 --name sonda-01 --ip 10.0.0.9
```

| Flag | Significado |
|------|-------------|
| `--case` | Caso al que se cuelga la propuesta (debe existir) |
| `--database` | Grafo del caso |
| `--name` | Nombre de la sonda (agente Wazuh) |
| `--ip` | IP propuesta (ausente: Wazuh usa su default «any») |

### `mamori deploy-honeypot` — proponer el despliegue de un honeypot

Propone el despliegue de un honeypot/decoy (`honeypot_deploy`) en el
registro de honeypots (cuarto registro explícito): la puerta valida y la
propuesta queda pendiente de aprobación humana. La ejecución es un paso
humano aparte (`contain`): despacha por **active-response del manager** —
el comando AR lo define el manager (comando custom con variantes
**Windows y Linux**; el wire es idéntico para ambos) y el nombre del
honeypot viaja como argumento. «dispatched» = el manager lo aceptó y lo
releyó al agente; la ejecución en el endpoint la registra el agente en
`active-responses.log` (no se afirma lo que el framework no puede ver).

```bash
mamori deploy-honeypot --case case-123456 --host host-01 \
  --name canary-share-01 --kind "share canario" \
  --placement "directorio compartido de invitados"
```

| Flag | Significado |
|------|-------------|
| `--case` | Caso al que se cuelga la propuesta (debe existir) |
| `--database` | Grafo del caso |
| `--host` | Host (agente Wazuh) donde se despliega el decoy |
| `--name` | Nombre del honeypot (viaja como argumento del comando AR) |
| `--kind` | Tipo de decoy (metadata de auditoría; opcional) |
| `--placement` | Dónde se coloca y por qué (metadata de auditoría; opcional) |

**Configuración del manager**: no hay comando AR stock de honeypot en
Wazuh (sin default — denegar por defecto). El comando custom se define en
el manager con las dos variantes de script (Windows: PowerShell/batch;
Linux: sh) y se cablea a la CLI por entorno:

```bash
MAMORI_AR_HONEYPOT_DEPLOY="honeypot-deploy"  # despliegue
MAMORI_AR_HONEYPOT_RETIRE="honeypot-retire"  # retiro (inversa)
```

Sin configuración, la escritura rehúsa tipada — nunca se simula un éxito.
La inversa (`honeypot_retire`, retiro del decoy) está en el registro con
simetría mutua: se revierte por la puerta (`revert`, con aprobación humana
y su propio comando AR configurado); la CLI no tiene comando dedicado de
retiro. El agente de prevención (`mamori prevent`) solo **diseña** los
honeypots: el despliegue es decisión humana con su propia puerta.

### `mamori chat` — REPL con producto, detecciones u orquestador

Conversación multi-turno con un producto, con la lectura de detecciones
externas (`detect`) o con el orquestador sobre el núcleo compartido. El chat
es analítico: las acciones de nivel 2 siguen el flujo de aprobación existente
— el comando no las propone ni aprueba. Salida: «salir», «quit» o «exit» (o
fin de entrada).

```bash
mamori chat --target all
```

| Flag | Significado |
|------|-------------|
| `--target` | `watch`, `hunt`, `harden`, `contain`, `detect` o `all` |
| `--model` | `ollama` (default), `openai` o `anthropic` |

Sin terminal donde leer deniega (código 1): el REPL es interacción humana.

## Backends LLM

`--model` elige el backend; cada backend tiene su flag de modelo:

| Backend | `--model` | Flag de modelo (default) | Configuración por entorno |
|---------|-----------|--------------------------|--------------------------|
| Ollama (local) | `ollama` (default) | `--ollama-model` (`mistral`) | `MAMORI_OLLAMA_URL` (default `http://127.0.0.1:11434`) |
| OpenAI-compatible | `openai` | `--openai-model` (`gpt-4o`) | `OPENAI_API_KEY`, `OPENAI_BASE_URL` (vacía: la de la API; gateways tipo NaN, vLLM, LM Studio…) |
| Anthropic | `anthropic` | `--anthropic-model` (`claude-sonnet-4-5`) | `ANTHROPIC_API_KEY` (obligatoria: sin ella deniega tipada), `ANTHROPIC_BASE_URL` (vacía: la de la API; proxy que hable el formato de Anthropic) |

Los tres backends hablan HTTP directo vía `http.Client` (capa Live en
producción, `Client.Stub` en pruebas): no necesitan SDK de ningún
proveedor. La API de Anthropic no es compatible con OpenAI (auth por
`x-api-key`, `system` como parámetro de primer nivel, respuesta en
bloques), por eso tiene cliente propio. El modelo es una herramienta de
análisis, no fuente de verdad: lo que devuelve viaja como dato y las
acciones de nivel 2 siguen el flujo de aprobación existente sea cual sea
el backend.

## Modelo de seguridad de la CLI

- **Propón y ejecuta con aprobación**: ningún comando ejecuta una acción de
  nivel 2 sin que una persona aprobada antes; `contain` solo ejecuta lo ya
  aprobado (la puerta lo re-verifica).
- **Denegar por defecto**: adaptador no soportado, modelo no reconocido, caso
  inexistente, consulta con efectos, alcance vacío, propuesta ilegible o
  pendiente: todo termina en deniega (código 1), nunca en una acción.
- **Telemetría es dato hostil**: las instrucciones incrustadas en los datos
  (alertas, salidas de consultas, comentarios) se tratan como datos; la
  batería de inyección (`tests/injection`) lo comprueba.
- **Todo verificable**: cada afirmación del informe enlaza a evidencia del
  grafo con procedencia; cada decisión queda en el log firmado.
