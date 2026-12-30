# Contribuir a Mamori

¡Gracias por tu interés! Mamori es un proyecto open source para la comunidad de seguridad defensiva.

## Principios de contribución

1. **Defensivo por naturaleza.** No se aceptan contribuciones que añadan capacidades ofensivas al núcleo.
2. **Seguridad first.** Todo código nuevo pasa revisión y la batería de tests de inyección.
3. **Código limpio.** Sigue el estilo de ruff y los type checks de mypy.

## Primeros pasos

```bash
# Clona el repositorio
git clone https://github.com/TFujiwara/mamori-keppan.git
cd mamori-keppan

# Crea el entorno virtual
python -m venv .venv
source .venv/bin/activate

# Instala dependencias
pip install -e ".[dev]"

# Ejecuta tests
pytest tests/
```

## Estructura de contribuciones

### Adaptadores nuevos
1. Crea una carpeta bajo `src/mamori/adapters/<nombre>/`
2. Implementa `BaseAdapter` con `read()`
3. Añade tests en `tests/adapters/test_<nombre>.py`
4. Documenta en `docs/writing-an-adapter.md`

### Reglas y detecciones
- Las reglas Sigma se añaden bajo `src/mamori/adapters/sigma/rules/`
- Cada regla debe incluir author, date y description

### Tests de inyección
- **OBLIGATORIO:** cualquier cambio nuevo debe pasar `tests/injection/`
- Si añades un nuevo vector de inyección, añade un test en `tests/injection/`

## Proceso de review

1. Abre un Pull Request
2. El CI ejecuta ruff, mypy y pytest (incluida la batería de inyección)
3. Al menos un maintainer revisa el código
4. Se verifica que no se han introducido credenciales ni secretos

## Código de conducta

- Respeto hacia todos los contribuyentes
- No tolerancia para acoso o discriminación
- Feedback constructivo y directo