# montador·casa

PWA para planificar la distribución de los muebles de casa.

- **Montar**: plano en planta con estilo croquis. Arrastra muebles desde la bandeja, muévelos, gíralos y mira las distancias.
- **Construir**: crea muebles a partir de cajas y cilindros, con medidas en cm.
- **Ver**: visor 3D (maqueta o paseo en primera persona). En móvil solo está disponible este modo.

## Uso

```
npm install
npm run dev      # desarrollo en http://localhost:5173
npm run build    # versión final en dist/ (estática, se puede subir a cualquier hosting)
```

## El plano de la casa

Es fijo y se define a mano en [`src/casa.ts`](src/casa.ts): paredes por su eje y grosor, puertas y ventanas como huecos en una pared, y estancias (solo para el nombre y el suelo en 3D). Todo en centímetros.

## Datos

Los muebles y su colocación se guardan en el navegador. **Exportar** descarga un `.json` e **Importar** lo carga (así se lleva al móvil).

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
| M | medir |
| F | encuadrar |
| Ctrl+Z / Ctrl+Y | deshacer / rehacer |
