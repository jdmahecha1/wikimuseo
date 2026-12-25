# Wikimuseo

Un museo 3D sin final que se recorre en primera persona en el navegador y se arma con Wikipedia.

**Recorrerlo:** https://jdmahecha1.github.io/wikimuseo/ (computador con teclado y ratón).

![Recorrido por la sala del artículo Faro, con fotos de faros en las paredes, hasta cruzar una puerta](docs/recorrido.gif)

- Cada artículo es una sala.
- Las imágenes del artículo cuelgan en las paredes como cuadros, con su pie de foto, su autor y su licencia.
- El resumen va en un atril a la entrada y cada sección tiene su placa.
- Cada enlace del artículo es una puerta que lleva a la sala de ese artículo.

Se entra por un vestíbulo con algunos artículos de inicio, una puerta al azar y un buscador (tecla F). La Wikipedia puede ser en español, inglés, portugués, francés, italiano, alemán o catalán.

## Cómo funciona

- **Salas bajo demanda.** Una sala se pide a la API solo cuando el visitante se acerca a su puerta. La puerta se abre cuando la sala está lista. Solo hay geometría para la sala actual y la vecina hacia la que se camina; al alejarse, la vecina se libera (geometrías, texturas e imágenes).
- **Un mundo que siempre está en el origen.** Al cruzar una puerta, la sala nueva pasa a ser el origen y todo lo demás se reubica. Así no se acumula error de coma flotante aunque el recorrido sea largo, y las salas nunca se encuentran porque solo hay una puerta abierta a la vez.
- **Disposición calculada.** El fondo de cada sala crece con su contenido. Las puertas van al fondo y a los extremos lejanos de las paredes; las imágenes y las placas siguen el orden de lectura del artículo.
- **Poco peso.** Muros, pisos y marcos de una sala se unen en pocas mallas (unas 50 llamadas de dibujo), las texturas del edificio se dibujan una vez en canvas y se comparten, las fotos son miniaturas de 500 px decodificadas fuera del hilo principal y el texto de placas y cartelas se dibuja repartido entre cuadros.
- **Respeto por la API.** Cada sala cuesta 4 peticiones, como máximo 3 a la vez, con caché en memoria (las salas visitadas no se vuelven a pedir), caché de la CDN (`maxage`) y espera de `Retry-After` si Wikipedia responde 429. Las peticiones se identifican con la cabecera `Api-User-Agent`.

## Fuentes de datos

| Qué | De dónde |
| --- | --- |
| Texto (resumen y secciones) | `action=query&prop=extracts` (TextExtracts) |
| Enlaces de la introducción, en orden | `action=parse&section=0` |
| Imágenes del artículo y su sección | `/api/rest_v1/page/media-list` |
| Miniatura, autor y licencia | `action=query&prop=imageinfo&iiprop=extmetadata` |

## Desarrollo

```
npm install
npm run dev
```

Con `?fps` en la dirección se ven los cuadros por segundo, las llamadas de dibujo y las texturas en memoria.

## Pruebas

```
npm test            # Vitest: lectura de la API, disposición, colisiones y recorrido
npm run test:e2e    # Playwright: caminar de puerta en puerta, memoria, vestíbulo, buscador
```

Las pruebas no salen a la red: usan respuestas reales de Wikipedia grabadas en `tests/fixtures` con `npm run fixtures`.

## Licencia

El código es de toriikarii, con todos los derechos reservados (ver [LICENSE](LICENSE)). El contenido de Wikipedia y de Commons conserva sus propias licencias.

## Créditos

Los textos vienen de Wikipedia bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) y las imágenes de Wikimedia Commons, cada una con la licencia que indica su cartela. Las respuestas grabadas en `tests/fixtures` también son contenido de Wikipedia bajo CC BY-SA 4.0.

Letra: Source Serif 4 (SIL Open Font License).
