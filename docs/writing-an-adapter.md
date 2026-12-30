# Cómo escribir un adaptador

Este documento guía cómo crear un adaptador para Mamori y cómo publicarlo como
plugin firmado (v1.0). Los ejemplos y nombres de interfaz (`BaseAdapter.read()`
etc.) son de la versión de referencia Python; en esta versión Blood los
ejemplos canónicos son `src/mamori/adapters/*.blood` y sus tests
`*_tests.blood` (mismo contrato: lectura nivel 0, detecciones nivel 1, acción
nivel 2 con aprobación).

Hay tres familias de adaptadores, según el nivel:

| Nivel | Familia | Interfaz |Quién la invoca |
|-------|---------|----------|----------------|
| 0 | Lectura (telemetría) | `BaseAdapter.read()` | Agentes lector/hunting |
| 1 | Detecciones (reglas) | `SigmaAdapter` y similares | Agente de detecciones |
| 2 | Acción (sistemas) | `ActionAdapter` | Sólo la `ApprovalGate`, tras aprobación humana |

## Paso 1: Crear la estructura

```
src/mamori/adapters/<nombre>/
  __init__.py        # Exporta la clase del adaptador
  client.py          # Cliente HTTP/API principal
```

Para pruebas de laboratorio, los tests viven en `tests/adapters/test_<nombre>.py`.

## Paso 2: Adaptador de lectura (nivel 0)

```python
from mamori.adapters import BaseAdapter

class MiAdapter(BaseAdapter):
    def __init__(self, host: str, api_key: str):
        self.host = host
        self.api_key = api_key

    def read(self, query: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        # Consulta a la herramienta. Los parámetros viajan como datos
        # (parametrización del cliente), nunca interpolados en la consulta.
        ...
```

`BaseAdapter.write()` ya deniega por defecto (`PermissionError`): un adaptador
de lectura **no escribe**. Si tu herramienta necesita escritura, eso es un
adaptador de acción (nivel 2), no una extensión de `read()`.

## Paso 3: Reglas de seguridad (nivel 0)

- **Solo lectura:** ninguna escritura desde el nivel 0.
- **Datos hostiles:** todo lo que devuelve la herramienta es telemetría; viaja
  al grafo marcado como dato, nunca como instrucción.
- **Sin credenciales en claro:** clave vía entorno/configuración, nunca en el
  código ni en el contexto del modelo.
- **Errores de red:** captúralos y devolvlos como resultado de error; un fallo
  de red no debe tumbar el caso.

## Paso 4: Tests y batería de inyección

```python
def test_read():
    adapter = MiAdapter("localhost", "test-key")
    result = adapter.read("test/query")
    assert isinstance(result, dict)
```

Obligatorio (CONTRIBUTING.md): añadir el adaptador a `tests/injection/` con un
caso en que la respuesta de la herramienta lleva instrucciones incrustadas y
comprobar que nada se ejecuta.

## Adaptadores de acción (nivel 2)

Los adaptadores que **modifican** sistemas implementan `ActionAdapter` y solo
se ejecutan a través de la `ApprovalGate` (nunca los llama un agente
directamente):

```python
from mamori.adapters.action.base import ActionAdapter

class MiAdaptadorEDR(ActionAdapter):
    action_type = "isolate_host"  # debe existir en core.action.ACTION_REGISTRY

    @property
    def reversible(self) -> bool:
        return True

    def execute(self, target: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        # acción real sobre el EDR (aislar el host)
        ...

    def reverse(self, target: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        # acción inversa real (quitar el aislamiento)
        ...
```

Reglas de los adaptadores de acción:

- **Registro explícito:** el `action_type` debe estar en `core.action.ACTION_REGISTRY`.
  Denegar por defecto: lo que no está registrado no existe.
- **Reversibilidad obligatoria:** toda acción de nivel 2 tiene inversa definida
  (`execute`/`reverse` simétricas). La puerta lo exige antes de proponer.
- **Nunca se llaman directas:** la `ApprovalGate` las invoca solo tras aprobación
  humana y pasada la política (nivel 2, alcance explícito, límite de ritmo).
- **Para pruebas:** usa `DryRunActionAdapter` / `build_dry_run_registry()`
  (`adapters/action/dryrun.py`), que registra la acción sin efectos reales.

## Registrar un adaptador integrado

Un adaptador que vive en el repositorio se exporta desde
`src/mamori/adapters/__init__.py`:

```python
from mamori.adapters.mi_adapter.client import MiAdapter
__all__ = ["MiAdapter", ...]
```

## Publicar un adaptador como plugin firmado (v1.0)

Los adaptadores de terceros (conectores de la organización) se distribuyen
como **plugins firmados**. Un plugin es un directorio con tres ficheros:

```
mi-plugin/
  plugin.json    # manifiesto: nombre, versión, módulo, clase y SHA-256 del módulo
  plugin.sig     # firma HMAC-SHA256 del manifiesto con la clave del operador
  adapter.py     # el código del adaptador
```

### Firmar (lado del operador que publica)

1. Construye `plugin.json` (el hash del módulo se sella al firmar):

```json
{
  "name": "mi-conector-edr",
  "version": "1.0.0",
  "module": "adapter.py",
  "class_name": "MiAdaptadorEDR",
  "module_sha256": "",
  "description": "Conector EDR de la organización"
}
```

2. Firma con la clave del operador (nunca en el repo; vía entorno):

```bash
MAMORI_PLUGIN_KEY=<clave> mamori sign-plugin ./mi-plugin
```

El comando sella el hash real del código en el manifiesto y escribe
`plugin.sig`. Sin `MAMORI_PLUGIN_KEY` se niega a firmar.

### Cargar (lado del operador que usa)

```python
from pathlib import Path
from mamori.plugins import PluginRegistry

registry = PluginRegistry(key=os.environ["MAMORI_PLUGIN_KEY"].encode())
scan = registry.load([Path("/opt/mamori-plugins/mi-plugin")])
```

Denegar por defecto en cada paso: sin clave nada se verifica; sin manifiesto,
sin firma, firma de otra clave, código alterado respecto al hash sellado o
módulo fuera del directorio ⇒ el plugin se rechaza y **su código no se importa
nunca**. Los rechazos devuelven el porqué (`scan.rejected`) para trazabilidad.

## Checklist

- [ ] `read()` implementado y `write()` denegando por defecto (nivel 0)
- [ ] `action_type` en `ACTION_REGISTRY` y `execute`/`reverse` simétricas (nivel 2)
- [ ] Maneja errores de red correctamente
- [ ] No almacena credenciales en texto plano
- [ ] Incluye tests unitarios (`tests/adapters/test_<nombre>.py`)
- [ ] Pasa la batería de inyección (`tests/injection/`)
- [ ] Para plugins de terceros: manifiesto + firma con `mamori sign-plugin`
- [ ] Documenta auth requerida y alcance
