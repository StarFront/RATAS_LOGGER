# Albion Loot Logger Viewer

Dashboard web para comparar loot de combate vs depositos en cofre a partir de CSV. Permite identificar faltantes por jugador e item, con visualizacion por imagenes y filtros.

## Caracteristicas
- Carga de dos CSV (cofre y combate) con drag & drop.
- Deteccion automatica de separador (coma, punto y coma o tab).
- Normalizacion de texto: minusculas, sin tildes y espacios consistentes.
- Comparacion por jugador + item con estados: depositado completo, faltante o no depositado.
- Vista por jugador con imagenes de items (API de Albion).
- Filtros por jugador, item y solo faltantes.
- Totales por jugador y porcentaje de cumplimiento.

## Formatos esperados
**Chest Loot (cofre)**
- Fecha
- Jugador
- Objeto
- Encantamiento
- Calidad
- Cantidad

**Combat Loot**
- timestamp_utc
- looted_by__name
- item_id
- item_name
- quantity

## Uso
1. Abre `index.html` en tu navegador (o usa un servidor local).
2. Carga el CSV de cofre y el CSV de combate.
3. Explora la tabla y la vista por jugador para revisar depositos y faltantes.

## Notas
- Si un icono no aparece, la API de imagenes puede no tener ese `item_id`.
- Se intenta un fallback removiendo el sufijo de encantamiento (ej: `@3`).

## Despliegue en Vercel
Este proyecto es estatico. Incluye `vercel.json` para enrutar todo a `index.html`.

## Archivos clave
- `index.html`: estructura de la interfaz
- `styles.css`: estilos
- `app.js`: logica de parseo, normalizacion y comparacion
