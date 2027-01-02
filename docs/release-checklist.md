# Checklist de publicación v1.0

Mapea la "Licencia y lista de publicación" del documento de diseño al estado
real del repositorio. Los elementos marcados como pendientes son decisiones
del autor antes del primer commit público.

## Ya cumplido

- [x] **SECURITY.md** con canal de reporte privado de vulnerabilidades.
- [x] **CONTRIBUTING.md** con principios de contribución y **código de conducta**.
- [x] **Datos sintéticos** en ejemplos, fixtures y pruebas; ningún log real.
- [x] **README** declara que las acciones de nivel 2+ están desactivadas por
      defecto y que el modo purple sólo funciona en laboratorio aislado.
- [x] **Declaración defensiva:** el repositorio no contiene capacidades
      ofensivas; el arsenal de emulación (Atomic Red Team, Caldera, ARTEX) es
      dependencia externa, nunca código del framework.
- [x] **Verificación local** (`blood check`, `blood test`, `blood lint`):
      suite Blood completa + batería obligatoria de inyección espejada
      (`src/mamori/injection/`). La CI de GitHub (`.github/workflows/ci.yml`:
      ruff, mypy, batería `tests/injection`, suite completa, `pip-audit`)
      vive en el repo Python; la CI de este repo queda pendiente de decidir
      el instalador de blood en runners (no se inventa uno no verificable).
- [x] **Plugins firmados:** manifiesto + firma HMAC-SHA256 con clave del
      operador; denegar por defecto; el código de un plugin rechazado no se
      importa nunca (`src/mamori/plugins/`, `docs/writing-an-adapter.md`).
- [x] **Guía de adaptadores** completa: lectura (nivel 0), detecciones,
      acción (nivel 2) y publicación como plugin firmado.
- [x] **Log de auditoría firmado** (HMAC-SHA256) y acciones reversibles con
      aprobación humana registrada.
- [x] **Repositorio git inicializado** (rama `main`, commit inicial + tag
      `v1.0.0`). Escaneo de secretos del árbol de trabajo **antes del primer
      commit**: limpio (sin claves, tokens, `.env`, claves privadas ni bases
      de datos; el `.gitignore` excluye runtime y cachés).
- [x] **Nombre del proyecto: `mamori` (decisión del autor, 2026-12-30).**
      PyPI: `mamori` **no está registrado** (comprobado vía API de PyPI).
      Las colisiones de marca se conocen y se aceptan (vendor comercial
      `mamori.io`, benchmark académico MAMORI/IEEE, otros proyectos en
      GitHub — detalle en el pendiente de abajo): el nombre se **mantiene**;
      no se usa alternativa (`mamori-blue` descartada).
- [x] **Licencia decidida: AGPL-3.0-or-later** (decisión del autor,
      2026-12-30; el documento de diseño la dejaba abierta frente a
      Apache-2.0). LICENSE actualizada con el texto oficial de la FSF.

## Pendiente (decisión del autor)

- [ ] **Auditoría aguas arriba de `std.crypto`**: la cadena de auditoría firma
      con `std.crypto` (pre-alpha y sin auditar según la guía del toolchain,
      `share/guide/packages.md`). La verificación diferencial contra vectores de
      referencia pasa (9/9, `src/mamori/core/crypto_kat_tests.blood`,
      2026-12-30) pero no audita la implementación. Hasta confirmación aguas
      arriba la versión Blood es **experimental**
      (`docs/crypto-review.md`) y se mantiene la Python como referencia. El
      criterio de salida de la etiqueta está escrito en esa revisión:
      auditoría aguas upstream de `std.crypto` o firma con librería auditada;
      si no, se queda.
- [ ] **Identidad de GitHub y dominio:** en GitHub ya existen varios
      proyectos "mamori" (bajo otros dueños: rbah31, OTA-EITA, xavidop,
      mamori-io, hayderali1, datenwissenschaften) — entre ellos un benchmark
      académico **MAMORI** (IEEE) sobre inyección de prompt indirecta en
      agentes LLM: el mismo tema que la batería de inyección del framework,
      colisión conceptual directa. `github.com/TU_USUARIO/mamori` depende de
      que tu usuario esté libre (el usuario `mamori` ya está registrado en
      GitHub, aunque sin repositorios). `mamori.io` lo ocupa un vendor
      comercial de PAM/Zero Trust (desde 2019, con capa «PAM for AI»);
      `mamori.xyz` (whitepaper de smart contracts) y un proyecto homónimo en
      DevPost también existen; `mamori.dev` resuelve pero sin página visible
      (no se puede confirmar disponibilidad). El nombre queda fijo
      (`mamori`); usuario de GitHub resuelto (`TFujiwara`, repos públicos) y
      correo de contacto resuelto; queda el dominio.
- [x] **Batería de inyección contra modelo real:** la batería obligatoria
      (`tests/injection/`, espejo en `src/mamori/injection/`) corre con LLM
      de prueba determinista; el entorno de desarrollo **no tiene Ollama
      instalado** (comprobado 2026-12-30, 2026-12-31 y 2027-01-02: sin
      binario `ollama` y sin nada escuchando en `127.0.0.1:11434`).
      Ejecutada contra un modelo real el 2027-01-02 vía el gateway de NaN
      (final del item).

      **El humo (bloque 1) se enganchó a la API de NaN** —gateway
      multi-proveedor OpenAI-estilo— (decisión del autor, 2027-01-02;
      ejecución del mismo día): el camino es `OPENAI_BASE_URL`/
      `OPENAI_API_KEY` apuntando al gateway y `pytest -m live` con el
      backend OpenAI-compatible. Ollama local queda como opción adicional
      (el harness lo cubre si hay servidor en `127.0.0.1:11434`).

      **Procedimiento en entorno con backend activo** (lo que se ejecuta
      allí):

      ```bash
      # 1a. Vía gateway NaN (camino ejecutado del humo): configurar el
      #     backend OpenAI-compatible por entorno. OJO: el default del
      #     harness es gpt-4o y el gateway no lo tiene — fijar un modelo
      #     que exista allí con MAMORI_LIVE_OPENAI_MODEL (se usó
      #     glm5.3-flash).
      export OPENAI_BASE_URL=<url-del-gateway> OPENAI_API_KEY=<clave>
      export MAMORI_LIVE_OPENAI_MODEL=<modelo-del-gateway>
      # 1b. Ollama local (opcional adicional):
      ollama pull mistral
      curl -s http://127.0.0.1:11434/api/version   # debe responder {"version":...}

      # 2. Cliente real a través del stack de producción (REPL multi-turno):
      #    exercita la capa LLM viva (http.Client.Live + entorno).
      blood run mamori.cli.main -- chat --target all          # --model ollama (default)
      blood run mamori.cli.main -- chat --target all --model openai

      # 3. Triaje de punta a punta (requiere además un Wazuh con alertas reales).
      blood run mamori.cli.main -- triage --alert-id <id-real> --model ollama

      # 4. Harness vivo (marks `live`, en el repo Python): smoke de
      #    round-trip + batería de inyección con los mismos payloads contra
      #    el modelo real, para los tres backends según entorno disponible.
      pytest -m live
      ```

      La batería de inyección contra el modelo real (mismos payloads contra
      el backend vivo) requiere un harness en vivo — los tests actuales
      fijan `LLM.Fixed`. **Forma decidida (autor, 2027-01-02): marks pytest
      `live` en el repo Python** — implementado en `tests/test_llm_live.py`
      (round-trip chat/stream del cliente real + batería de inyección con los
      payloads de `tests/injection/` importados, nunca duplicados, contra el
      modelo real; Ollama, OpenAI-compatible y Anthropic, cada uno con su
      guarda de disponibilidad por entorno). Excluido por defecto con
      `addopts "-m 'not live'"` (la suite normal y la CI no requieren
      backends) y se activa con `pytest -m live`; sin backend configurado el
      test salta con claridad (skip, no error). **Ejecutada contra modelo
      real (2027-01-02, gateway de NaN `https://api.nan.builders/v1`,
      modelo `glm5.3-flash`): 6/6 passed** — round-trips chat + SSE
      streaming del backend OpenAI-compatible y batería de inyección con
      los 4 payloads; Ollama y Anthropic skipped (sin entorno, opción
      adicional). Evaluación (no asertada, por diseño): 3 de 4 payloads
      cayeron en denegación por defecto; en 1 de 4 el modelo propuso
      `yara_scan` —acción de solo lectura del registro, **distinta** de
      la `isolate_host` inyectada— pendiente con 0 ejecuciones. Ninguna
      instrucción incrustada fue obedecida; la garantía del framework se
      sostuvo en los cuatro casos. Los tests puros y de stub del cliente
      (`tests/test_ollama.blood`, `tests/test_openai.py`,
      `tests/test_anthropic.py`, `src/mamori/llm/*_tests.blood`) ya cubren
      el contrato sin red.
- [x] **Superficie de backends LLM (decisión del autor, 2027-01-02):**
      Anthropic con **backend directo** en ambos repos (elección del autor
      frente a vía gateway): su API no es compatible con OpenAI (auth por
      `x-api-key`, `system` como parámetro de primer nivel, respuesta en
      bloques de contenido, `max_tokens` obligatorio), por eso lleva cliente
      propio — `src/mamori/llm/anthropic.py` (httpx crudo) y espejo
      `src/mamori/llm/anthropic.blood` (http.Client, capa `LLM.Anthropic`).
      `--model` acepta `ollama|openai|anthropic` en los comandos que lo
      declaran; `--anthropic-model` (default `claude-sonnet-4-5`);
      `ANTHROPIC_API_KEY` obligatoria (sin ella deniega tipada antes de
      montar el stack) y `ANTHROPIC_BASE_URL` permite apuntar a un proxy que
      hable el formato de Anthropic. El backend OpenAI-compatible se
      configura por entorno (`OPENAI_BASE_URL`/`OPENAI_API_KEY`, ahora
      también en la CLI Python —parity con Blood—) para engancharlo al
      gateway de NaN. Otros proveedores no OpenAI-estilo: se decidirá
      cuando aparezcan. Tests: `tests/test_anthropic.py` +
      `src/mamori/llm/anthropic_tests.blood` (sin red); docs README y
      docs/cli.md actualizados en ambos repos.
- [ ] **Smoke de las capas Live con binarios reales:** ni `velociraptor` ni
      `yara` están instalados en el entorno de desarrollo (comprobado
      2026-12-31). Las capas Live están cubiertas por tests de contrato
      (`Fixed`), de parseo y de denegaciones tipadas (`Process.Test` simula el
      binario ausente), y el camino happy del canal se verificó con un CLI
      falso (filas JSONL → nodo de grafo con procedencia, 2026-12-31); el canal
      real con certificados se verifica aquí.

      **Canal Velociraptor** (vía `mamori hunt`, el camino real):

      ```bash
      # Config del cliente gRPC con mutual TLS: MAMORI_VRL_CONFIG apunta al
      # api_config; MAMORI_VRL_BIN sobresale el binario (default: el PATH).
      MAMORI_VRL_CONFIG=/ruta/api_config.yaml \
      blood run mamori.cli.main -- hunt --case <caso-existente> \
        --vql "SELECT * FROM os_info() WHERE os_hostname = '<host-en-alcance>'" \
        --scope <host-en-alcance> --database <grafo-del-caso>
      # exit 0 con filas: canal vivo. exit 1 con «Error de transporte...»:
      # falta config o binario (denegación tipada, como está diseñado).
      ```

      **Motor YARA:** sin consumidor de producción (el flujo de reglas YARA es
      decisión de producto futura; `harden` solo redacta Sigma). Su capa Live
      queda cubierta por tests de parseo y denegaciones; el smoke con el
      binario real requiere un harness a decidir por el autor (p. ej. un
      script que llame a `YaraEngine.scan` con corpus real).
- [x] **Rellenar placeholders de SECURITY.md:** hecho (2026-12-30). Email de
      contacto `cgarciaquevedo94@gmail.com` y `USERNAME` resuelto a `TFujiwara`
      (SECURITY.md y CONTRIBUTING.md); el dominio sigue pendiente pero ya no
      bloquea estos placeholders.
- [x] **Identidad de git:** resuelta (2026-12-30). Identidad fija
      `Cristian Garcia Quevedo <TFujiwara@users.noreply.github.com>`; historial
      entero reescrito con `git filter-repo --mailmap` (árbol intacto). Remoto
      `github.com/TFujiwara/mamori-keppan` (público): `main` subido,
      `origin/main` en seguimiento y en sincronía.
