# Blood frente a Python: mejoras de la versión Blood

Mamori vive en dos repos separados:

| Versión | Repo | Estado |
|---------|------|--------|
| **Python** | `mamori` (nombre PyPI) | Referencia v1.0.0, espejo vivo: recibe los mismos cambios que la línea Blood — núcleo, agentes y CLI ejecutable (`mamori` como script de consola) |
| **Blood** | `mamori-keppan` (este repo) | Línea viva (**experimental** hasta que Blood audite `std.crypto`): puerto tipado del mismo producto, con las mejoras de este documento |

Ambas versiones comparten el mismo modelo de seguridad (separación lector/actor,
aprobación humana en nivel 2, registro firmado con esquema 2, denegar por
defecto) y las mismas baterías de prueba espejadas (`tests/injection/` ↔
`src/mamori/injection/`). Lo que cambia es el lenguaje y lo que ese lenguaje
permite verificar en compilación.

## 1. Errores tipados en la firma

Cada función declara en la firma lo que puede fallar: `fails { IoError,
StoreError, ApprovalError, ... }`. Un `try expr` sin `catch` produce un
`Result<T, E>`: el fallo viaja en el tipo, no en una excepción suelta que
mypy no mira. En Python los contratos de excepción viven solo en docstrings.

Ejemplo real (`src/mamori/core/approval.blood`): `approve`/`deny` fallan
{IoError, Errno, StoreError, ApprovalError, PermissionError}; el llamador
tiene que ramificar sobre esos cinco, no sobre «cualquier excepción».

## 2. Toolchain en compilación

- `blood check`: chequeo de tipos de todo el árbol.
- `blood lint`: avisos estáicos que mypy/ruff no tienen, como
  `unwired_export` (export público y testeado que ningún código de producción
  alcanza: código muerto o no cableado, detectado sin ejecutar nada).
- `blood test`: suite con caché incremental (última corrida: `executed=216
  cached=94` sobre 310 tests; pytest no cachea resultados de forma nativa).

## 3. Inyección de servicios en el lenguaje

`needs { std.sys.Fs, std.sys.Clock, ... }` declara dependencias y
`provide { ... }` las satisface en la raíz de composición. Los tests
sustituyen servicios enteros (`std.sys.MemFs`, `std.sys.Clock.Test`,
`std.sys.Random.Fixed`, `mamori.llm.LLM.Fixed`) sin monkeypatching de
globales: la doble es una capa más del mismo contrato, no un parche.

## 4. Propiedad y copias explícitas

Parámetros se prestan por lectura; mutuar exige propiedad, y compartir datos
exige `.clone()` explícito en el call site. El aliasing accidental —fonte de
bugs de mutación en Python— se vuelve visible en el código.

## 5. Web viva sobre el mismo núcleo

Esta versión sirve la interfaz (`blood run mamori.web.main`): SPA estática y
API JSON viva (`http.serve` + rutas `@http.get` con lista blanca, denegar por
defecto fuera de ella), bind a `127.0.0.1`. La versión Python no incluye
servidor web (decisión de puerto registrada: la web vive en el runtime de
Blood; el paquete Python no trae runtime Blood).

## 6. Núcleo sin dependencias de terceros

`package.blood` solo declara `http` y `yaml`, paquetes de la std de Blood.
La versión Python arrastra siete dependencias de runtime (pydantic, sqlalchemy,
aiosqlite, httpx, rich, pyyaml, jsonschema) y su superficie de suministro se
audita con `pip-audit`.

## Lo que Python conserva (trade-off honesto)

- **CLI ejecutable**: `mamori` es un script de consola en Python; en Blood la
  CLI existe como entrypoint binario (`src/mamori/cli/bin.blood`:
  `blood run mamori.cli.main -- <comando> [flags]`, superficie argparse del
  original), pero la distribución como script de consola propio (`mamori` en
  PATH) pertenece a la línea Python/PyPI. Los comandos de producto
  (`cmd_watch`…`cmd_audit_verify`) son biblioteca testeada
  (`src/mamori/cli/cli.blood`).
- **Ecosistema**: clientes ollama/openai/pyvelociraptor, ORM SQLAlchemy,
  distribución en PyPI.
- **Herramienta madura**: mypy/ruff/pytest con décadas-collective de pluginaje.
- **Referencia criptográfica**: Python firma con `hashlib` (battle-tested);
  Blood con `std.crypto` (pre-alpha según la guía del toolchain). Revisión
  diferencial y vectores de referencia en [`crypto-review.md`](crypto-review.md);
  hasta auditoría aguas arriba, esta versión es experimental (el criterio de
  salida de la etiqueta está escrito en la revisión).

## Cómo verificar cada afirmación

```bash
# esta versión (Blood)
blood check && blood test && blood lint
blood run mamori.web.main        # web viva

# versión Python (repo mamori, referencia v1.0.0)
pytest tests -q && ruff check src/ tests/ && mypy src/mamori/
```

Las cifras de esta página corresponden a la corrida del 2026-12-30: Blood
310/310 tests, Python 239/239, ambos con ruff/mypy o lint limpios.