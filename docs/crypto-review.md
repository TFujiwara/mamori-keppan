# Revisión criptográfica: la cadena de auditoría y la web de Blood

La web de esta versión se sirve sobre la std de Blood, y la guía del
toolchain avisa de que su criptografía y TLS no están auditadas. Eso choca con
lo que más importa en Mamori — la firma y la cadena del registro de auditoría
—, así que se revisó esa parte en dos niveles: lo que Mamori controla (fuente
en el repo) y `std.crypto` como caja negra (verificación diferencial contra una
implementación madura).

## Dónde vive el aviso

Toolchain de Blood v0.0.26, `share/guide/packages.md`:

> **Warning:** Blood's cryptography and TLS are early pre-alpha and unaudited:
> `std.crypto`, BLAKE3 in `std.hash`, `bls`, `kzg`, `merkle`, `secp256k1`,
> `tls`, and anything built on them, such as `jwt`. Don't use them in
> production.

## Qué toca en Mamori

- **La cadena de auditoría**: `core/audit.blood` sella cada entrada con
  HMAC-SHA256 vía `core/store.blood` (`sha256_hex`, `hmac_sha256_hex` →
  `std.crypto.sha256` / `std.crypto.HmacSha256`). Cadena: `prev_hash` →
  `entry_hash` → `signature`; `verify_chain` ramifica por `entry.schema`.
- **La web**: bind a `127.0.0.1`, HTTP en claro; la aplicación no cablea TLS
  (`http.tls`/`tls` no entran en `serve`). TLS solo entraría si el operador
  expone la interfaz.
- **La clave**: `MAMORI_AUDIT_KEY` como texto crudo del operador → bytes; sin
  clave, cadena encadenada pero sin firmar (avisa CLI y web). La clave nunca
  entra en el contexto del modelo.

## Qué se auditó

1. **Lo que Mamori controla** (revisión de fuente, en el repo): codificación
   hex en minúsculas (equivalente al `hexdigest` de Python), envoltorios de
   SHA-256/HMAC y `sign_if_keyed` (`store.blood`); construcción de cadena y
   verificación (`audit.blood`); manejo de clave y superficie de exposición
   (`serve.blood`). Sin hallazgos: denegar por defecto, log de solo añadir,
   sin clave no se finge firma.
2. **`std.crypto` como caja negra** (el fuente no viene en el toolchain: es un
   pack binario): verificación diferencial contra `hashlib` de Python con
   vectores de referencia — FIPS 180-4 para SHA-256 (vacío, `abc`, UTF-8 con
   kana, caso del grafo) y RFC 4231 caso 2 para HMAC-SHA256, más clave de
   operador y datos vacíos. Test permanente:
   `src/mamori/core/crypto_kat_tests.blood`.

**Resultado (2026-12-30): 9/9 aserciones en verde.** `std.crypto` reproduce
`hashlib` en todos los vectores. Un fallo inicial del test era un emparejamiento
equivocado del valor esperado en el propio test (vector del caso 1 de RFC 4231,
clave `0x0b*20` no UTF-8, puesto sobre la clave `Jefe`); corregido el par, todo
pasa — el valor que devolvió la toolchain coincidía con `hashlib`.

## Qué NO se auditó (y por qué no se certifica)

- **Interna de `std.crypto`**: fuente no disponible en el toolchain y
  pre-alpha según la guía. El KAT es verificación diferencial contra una
  implementación madura, no una auditoría de la implementación.
- **TLS**: no se usa en el diseño actual; si se expone la interfaz, el
  terminador TLS debe ser auditado y externo (proxy inverso), no el `tls`/
  `http.tls` de la std.
- **Certificación formal**: no es nuestra; la cadena de custodia de una firma
  exige auditoría independiente cuando el material criptográfico lo exige.

## Decisión (autor, 2026-12-30)

- La versión Blood y su web quedan etiquetadas **experimental** hasta que
  Blood audite `std.crypto` aguas arriba.
- Se mantiene la versión Python como referencia (firma con `hashlib`,
  battle-tested).
- No exponer la web; no usar la firma como única evidencia en producción
  hasta confirmación aguas arriba.
- El KAT queda como test permanente: si un toolchain futuro cambia
  `std.crypto`, la suite se pone roja y el cambio se ve el mismo día.

## Criterio de salida de «experimental»

Refina la decisión de arriba: la etiqueta se quita sólo por alguna de estas
dos vías, y ninguna fecha ni versión la retira por sí sola.

1. **Auditoría aguas upstream**: Blood publica una auditoría de `std.crypto`
   (fuente disponible y revisada por un tercero independiente) y el KAT
   diferencial sigue en verde contra la versión auditada.
2. **Firma con librería auditada**: esta versión pasa a sellar la cadena con
   una librería de implementación madura y revisable, manteniendo la cadena
   interoperable con la versión Python (prueba cruzada:
   `tests/fixtures/` y `src/mamori/core/interop_tests.blood`).

Si ninguna de las dos vías se cumple, **la etiqueta se queda para siempre**:
mientras dure, la versión Python sigue siendo la referencia y la firma Blood
no se usa como única evidencia en producción.