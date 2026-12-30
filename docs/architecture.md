# Arquitectura

## Visión general

Mamori es un framework Blue Team agéntico multiagente que separa estrictamente la lectura de la acción.

```
Analista → Orquestador → Planificador → Agentes → Adaptadores
                              ↓            ↑
                        Grafo del caso (memoria compartida)
                              ↓
                    Política y aprobación (humana)
                              ↓
                       Adaptadores de acción
```

## Componentes

### Orquestador
- Recibe el objetivo en lenguaje natural
- Abre el caso en el grafo
- Vigila límites de tokens, tiempo y alcance

### Planificador
- Descompone el objetivo en tareas dependientes
- Despierta por cambios del grafo (no por intervalos)
- Devuelve la siguiente tarea lista (dependencies met)

### Grafo del caso
- SQLite (v0.1) → grafo dedicado (v1.0)
- Cada nodo: procedencia completa (agente, herramienta, query, raw ref, modelo)
- Cada arista: relación + procedencia
- Cadena de hashes encadenados para integridad

### Agentes

| Agente | Nivel | Capacidad |
|--------|-------|-----------|
| Lector | 0 | Consultar, analizar, mapear — cero acciones |
| Engineer | 1 | Redactar reglas, informes, borradores |
| Responder | 2 | Aislar, bloquear, revertir — con aprobación humana |

### Adaptadores
- Un paquete por herramienta (Wazuh, Velociraptor, OpenSearch, Sigma)
- Expuestos vía MCP
- Separados en lectura y acción:
  - **Lectura (nivel 0):** implementan `BaseAdapter.read()`. `write()` deniega por defecto.
  - **Acción (nivel 2):** implementan `ActionAdapter` (`execute`/`reverse`). Solo se
    ejecutan a través de la `ApprovalGate`, tras aprobación humana y pasada la política.
    Cada acción del registro explícito (`core/action.py`) es reversible.

### Puerta de aprobación (`core/approval.py`)
- Único camino hacia una acción de nivel 2: proponer → decidir → ejecutar → revertir.
- El estado de cada acción se deriva del log de auditoría firmado (fuente autoritaria).
- El modelo y los modos automáticos **no pueden aprobar**: guarda de identidades prohibidas.
- La ejecución exige nivel 2 activo, alcance explícito y límite de ritmo.

### Motor de políticas
- Niveles de permiso (0-3)
- Alcance del caso (hosts, cuentas, redes)
- Límites de ritmo
- Aprobación humana para nivel 2+

### Registro de plugins firmados (`plugins/`)
- Plugins de terceros: manifiesto (`plugin.json`) con el SHA-256 del módulo +
  firma HMAC-SHA256 (`plugin.sig`) sellada con la clave del operador.
- Carga sólo tras verificar firma y hash; denegar por defecto en cada paso:
  sin clave, sin manifiesto, firma ajena o código alterado ⇒ el código del
  plugin no se importa nunca.
- Un plugin cargado no recibe poderes del framework: sólo se resuelve la clase
  del adaptador; la integración con nivel 2 pasa por la `ApprovalGate`.

## Flujo de triaje (v0.1)

1. Se recibe un objetivo: "Triaje de alerta Wazuh 123456"
2. El orquestador abre el caso
3. El planificador genera las tareas de triaje
4. El agente lector consulta Wazuh → analiza → mapea a MITRE
5. Se genera un informe Markdown con evidencias enlazadas

## Flujo de respuesta (v0.4)

1. El agente lector genera evidencia en el grafo (triaje/hunting).
2. El agente de respuesta (nivel 1) **propone** una acción del registro explícito,
   con la evidencia adjunta. Queda `proposed` (pendiente).
3. Una **persona** aprueba o deniega (`ApprovalGate.approve/deny`); el aprobador es
   humano identificado — el modelo nunca aprueba.
4. Si está aprobada y pasa la política (nivel 2 + alcance explícito + ritmo),
   `execute` lanza la acción vía adaptador de acción (nivel 2).
5. La acción es reversible: `revert` aplica su acción inversa.
6. Cada decisión queda en el log de auditoría **firmado** (HMAC sobre la cadena).

## Modo purple (v0.5)

Fuera del núcleo: el núcleo nunca lo importa. Vive en `src/mamori/purple/`.

1. **Salvaguarda de arranque**: el modo se niega a arrancar si el laboratorio
   no demuestra aislamiento (sondas de producción alcanzables ⇒ sin aislamiento;
   sin sondas configuradas ⇒ no se puede demostrar, denegar por defecto).
2. **Emulación**: cada técnica ATT&CK se lanza en el laboratorio y queda
   registrado qué se lanzó y cuándo (`SyntheticEmulator` de referencia; los
   backends reales — Atomic Red Team, Caldera, ARTEX — son dependencias
   externas, el arsenal ofensivo no vive en este repositorio).
3. **Detección**: el buscador base intenta encontrar rastros; lo que no
   encuentra es un hueco de visibilidad honesto.
4. **Ingeniería**: por cada hueco se redacta un borrador Sigma
   (`TemplateRuleDrafter` o vía `EngineerAgent`). Todo sale `status: test`;
   las reglas son borradores supervisados — pasan a producción solo con tu
   aprobación y revisión humana.
5. **Validación**: re-emulación con la regla activa + control de falsos
   positivos sobre el entorno limpio (línea base sin ataque).
6. **Matriz de cobertura**: ejecutada / detectada / regla propuesta / validada,
   exportable a Markdown.

## Seguridad por diseño

Mamori es una herramienta supervisada: propone y una persona decide cada
acción de nivel 2. El nivel 3 existe, pero viene apagado.

- La telemetría es un dato hostil
- Lectura y acción están separadas físicamente
- Sin acciones sin aprobación humana
- Todo verificable: cada conclusión → evidencia → procedencia
- El modo purple solo funciona en laboratorio demostrado aislado
- Ninguna regla de detección pasa a producción sin revisión humana
- Los plugins de terceros sólo se cargan firmados con la clave del operador
