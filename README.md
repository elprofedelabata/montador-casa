# montador·casa

PWA para planificar la distribución de los muebles de casa.

- **Montar**: plano en planta con estilo croquis. Arrastra muebles desde la bandeja, muévelos, gíralos y mira las distancias.
- **Construir**: crea muebles a partir de cajas y cilindros, con medidas en cm.
- **Ver**: visor 3D (maqueta o paseo en primera persona). 
Sin token de GitHub (y siempre en móvil) la app es de visita: **Ver** y **Plano**, que es Montar en modo consulta, con las herramientas de estancia, distancia y superficie pero sin poder tocar los muebles.

## Uso

```
npm install
npm run dev      # desarrollo en http://localhost:5173
npm run build    # versión final en dist/ (estática, se puede subir a cualquier hosting)
```

## El plano de la casa

Es fijo y se define a mano en [`src/casa.ts`](src/casa.ts): paredes por su eje y grosor, puertas y ventanas como huecos en una pared, y estancias (solo para el nombre y el suelo en 3D). Todo en centímetros.

## Datos

Los muebles y su colocación se guardan en `datos/proyecto.json`, en este repositorio. Cualquiera los lee; para guardarlos hace falta pegar un token de GitHub (icono de la nube).

## Atajos (Montar)

| Tecla | Acción |
|---|---|
| Rueda | zoom |
| Arrastrar el fondo / espacio + arrastrar | desplazar |
| R / Mayús+R | girar ±90° |
| Asa redonda | girar libre (a saltos de 15°, Mayús sin saltos) |
| Flechas | mover 1 cm (Mayús: 10 cm) |
| Alt al arrastrar | sin imán |
| Ctrl+D | duplicar |
| Supr | quitar del plano |
| E | información de una estancia |
| M | medir distancia |
| S | medir superficie |
| F | encuadrar |
| Ctrl+Z / Ctrl+Y | deshacer / rehacer |
