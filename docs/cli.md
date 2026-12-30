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
| `--model` | `ollama` (default) u `openai` |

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
perfil `responder`). El adaptador de referencia es dry-run: EDR/firewall/
identidad reales son integración de la organización.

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
