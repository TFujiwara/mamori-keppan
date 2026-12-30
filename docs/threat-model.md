# Modelo de amenazas para Mamori

## Amenaza principal: Prompt injection desde telemetría

El atacante controla logs, nombres de fichero, User-Agents, cuerpos de correo, etc. Todo dato hostil puede contener instrucciones para el agente.

| Amenaza | Ejemplo | Mitigación |
|---------|---------|------------|
| Prompt injection desde logs | Instrucciones en User-Agent, nombre de proceso | Datos en campos delimitados, marcados como no confiables |
| Escalada de permisos | Worker de hunting intenta aislar un host | Motor de políticas deniega por defecto |
| Exfiltración por LLM | Logs enviados a API externa | Modo local con Ollama; redacción de datos sensibles |
| Falsa alarma inducida | Atacante provoca eventos para bloqueos | Acciones son propuestas con evidencia, humano aprueba |
| Manipulación del grafo | Hallazgos falsos insertados | Cada nodo tiene procedencia verificable |
| Compromiso de credenciales | Token SIEM/EDR robado | Solo lectura, gestor de secretos, fuera del contexto del LLM |

## Separación lector/acción

La defensa central: el agente que lee datos no tiene herramientas que puedan causar daño.

```
[Agentes lectores] → solo read() → sin write()
[Agentes de respuesta] → write() → con aprobación humana
[Motor de políticas] → entre medio, deniega por defecto
```

## Modelo de confianza

- **Sistema interno:** confiable (orquestador, grafo, auditoría)
- **Adaptadores:** no confiables (interactúan con datos externos)
- **LLM:** herramienta de análisis, no fuente de verdad
- **Datos de telemetría:** hostiles por defecto
- **Operador humano:** autoridad final sobre acciones

## Plugins firmados (v1.0)

Los plugins de terceros (adaptadores de la organización) son **código no
confiable por defecto**. La ancla de confianza es la clave del operador
(`MAMORI_PLUGIN_KEY`):

- Un plugin sólo se carga si su manifiesto (`plugin.json`) coincide con el
  SHA-256 sellado del módulo **y** la firma HMAC-SHA256 valida con la clave
  del operador. Denegar por defecto: sin clave, sin manifiesto, firma ajena o
  código alterado ⇒ rechazo y el código **no se importa nunca**.
- La clave del operador es secreta y sólo la tiene quien publica plugins
  confiables. Quien tenga escritura en el almacén de plugins pero no la clave
  no puede cargar código (mismo modelo que la firma del log de auditoría).
- Un plugin cargado no recibe poderes del framework: el registro sólo resuelve
  la clase del adaptador. Ni la puerta de aprobación, ni el log, ni la política
  se exponen al plugin; la integración con nivel 2 pasa siempre por la
  `ApprovalGate` y la aprobación humana.
- La ruta del módulo debe residir dentro del directorio del plugin: sin fugas
  de ruta (`../../`) pese a firma válida.
