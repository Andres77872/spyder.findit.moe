# Spyder · findit.moe

Explorador de similitud visual en React, TypeScript, Three.js y d3-force-3d. Busca una imagen en las fuentes del **V4 raíz** de FindIt, compara los resultados en lista o grafo y amplía el mapa desde el inspector.

[Auditoría de la integración V4](docs/auditoria-v4.md) · [Auditoría de interfaz, navegación y rendimiento](docs/auditoria-ux.md) · [Nube 3D y comparación lateral](docs/nube-3d.md)

## Desarrollo local

Probado con Node.js 24 y pnpm 11.5.1. Con el API ya disponible en `http://localhost:5010`, ejecuta lo siguiente en este repositorio.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Abre [http://localhost:3000](http://localhost:3000). Vite exige ese puerto para que el origen coincida con la configuración CORS del API local. La cookie anónima requiere conservar el mismo sitio. Utiliza `localhost` en ambos extremos.

`VITE_API_BASE_URL` permite elegir el origen del API. Consulta [.env.example](.env.example). Sin esa variable, desarrollo usa `http://localhost:5010` y la compilación de producción usa `https://api.findit.moe`. Vite incorpora el valor al compilar. Revisa el valor de `.env` o defínelo explícitamente antes de distribuir el cliente. El origen de la web debe estar autorizado por el servidor y ser compatible con sus cookies.

## Explorar

1. Elige, pega o arrastra un JPEG, PNG, GIF o WebP. El API admite hasta 16 megapíxeles y limita la solicitud completa a 8 MiB.
2. En **Sources**, elige las fuentes y pulsa **Search similar**. Se solicitan clasificaciones G y S. El mapa admite hasta 128 imágenes canónicas.
3. Pulsa una miniatura o una fila para abrir sus metadatos. El inspector muestra dimensiones, ID de imagen, color indexado, similitud con la consulta, procedencia y publicaciones originales. Pulsa la vista previa para ampliar. Los botones de historial recorren las imágenes inspeccionadas.
4. En **Closest to this image**, elige una vecina para seguir la relación. El porcentaje de cada vecina compara ambas imágenes. **Link threshold** filtra conexiones entre pares y conserva la imagen seleccionada. **Show all** baja el umbral a cero si se ocultan todas.
5. **Search similar** en el inspector añade vecinos. **Cancel** durante la ampliación conserva el mapa. **Reset** recupera el conjunto inicial. **Query** muestra u oculta los controles de búsqueda y **Clear** descarta la sesión.

### Recorrer la nube 3D

Las imágenes más parecidas tienden a agruparse. La profundidad cambia con el ángulo de la cámara. Para comparar una pareja usa su porcentaje de similitud.

| Acción | Control |
|---|---|
| Girar alrededor del punto de interés | Arrastrar con el ratón o un dedo. **Orbit** inicia el giro automático. **Pause** o la navegación manual lo detienen. |
| Acercar o alejar la vista | Rueda sobre el punto de interés, gesto de pinza o **+** y **−**. |
| Atravesar la nube | Con el foco en el mapa, **W** avanza y **S** retrocede. También funciona **Mayús + rueda**. |
| Cambiar la vista | **X** lateral, **Y** superior y **Z** frontal. Pulsa los ejes de la brújula o los botones de **?**. |
| Girar alrededor de una imagen | Selecciona la miniatura y usa **Focus** en la ficha, o **F** en el mapa. Activa **Orbit** para ver cómo se distribuyen sus vecinos. |
| Desplazar, girar y restablecer | **Mayús + arrastre** o **Mayús + flechas** para desplazar, **Alt + flechas** para girar. **Reset view** recupera el encuadre frontal. |

### Conexiones y selección

- **Best links** conserva las conexiones más cercanas y los enlaces que unen grupos. **All links** dibuja todos los pares que alcanzan el umbral. **Nearby** centra la selección o el resultado más parecido al archivo y hasta cinco vecinos directos. Se activa automáticamente en mapas densos con poco espacio.
- Las etiquetas numeradas siguen el orden del inspector. El signo **+** identifica una ampliación. La conexión dorada y el porcentaje al pie permiten comparar una pareja.
- Las flechas recorren la lista o el mapa. **Inicio** y **Fin** saltan a los extremos. **Enter** o **Espacio** inspeccionan. **Esc** cierra la ampliación o el inspector.
- **List** funciona sin WebGL 2. Si el navegador bloquea el worker de D3, se conserva la nube tridimensional con una distribución uniforme. Las conexiones siguen representando la similitud.

## Verificación

```sh
pnpm test:run
pnpm lint
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

El comando `pnpm test:e2e` compila en un directorio temporal y usa Vite Preview en `localhost:4173` con el API simulado. Para validar además el servicio local real, configura el cliente con el origen local y ejecuta `pnpm test:live`. Esta prueba usa Vite en `localhost:3000` y requiere el API operativo, el índice V4 poblado y las nueve fuentes, incluida `safebooru`. Usa un PNG de prueba e intercepta las imágenes del corpus antes de mostrarlas. No inicia ni detiene el API.
