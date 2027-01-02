# Estante final de la portada

La foto del cierre (`assets/landing/portada/estante/`) es un render de Blender (Cycles), no una
fotografía. Aquí está la escena, para poder cambiar un libro, la luz o el encuadre.

1. `python3 get.py` baja a `tex/` las texturas y el entorno de Poly Haven (CC0). Crea antes `tex/`.
2. `python3 libros.py` escribe `libros.json`: título, medidas, encuadernación, color y tinta.
3. `node lomos.js` pinta cada lomo en `tex/lomo_<id>.png` con Playwright (blanco = tinta u oro).
4. `escena.py`, con Python 3.13 y `bpy==5.3.1`, hace el render. Móvil y escritorio:

       LOTE=f_m LIM=5 N=10 python escena.py x.png 1000 1300 130 movil todo 0
       LOTE=f_d LIM=5 N=10 python escena.py x.png 2200 1238 110 ancha todo 0

   Salen `_sol` y `_cielo` (la misma escena con y sin sol), diez recortes del libro de Cajal
   saliendo del estante y un `.json` con el sitio del recorte, que va en `.fin-libro` de `portada.css`.
5. `node a-webp.js f_m movil 1300 1238` y `node a-webp.js f_d ancha 1238 1178` los pasan a WebP y
   escriben la posición del recorte.

## En inglés

`/` lleva sus propias fotos en `estante-en/` y `capas-en/`. Los mismos pasos con `LENG=en` delante de cada
orden de `escena.py`, `capas.py`, `a-webp.js` y `capas-a-web.js`, y `node impresos.js en`. `libros.py` y
`lomos.js` ya sacan los dos estantes. Las medidas de los libros son las mismas: `.fin-libro` no cambia.

# Cabecera y sección «capas»

Misma mesa de roble y misma ventana. `base.py` tiene los materiales, el libro abierto, la luz y la función
que traduce la cámara a CSS; necesita las mismas texturas (`get.py`) y se ejecuta con el mismo Python.

- **Libro abierto** (`abierto.py`). Las páginas salen en blanco: el párrafo es HTML y va encima con la cámara
  del render. Salen la foto con sol, sin sol y seis recortes de la nota cayendo.

      python abierto.py f_ld 2200 52 ancha lote
      python abierto.py f_lm 1500 52 movil lote
      node libro-a-web.js . f_ld f_lm

  El último paso escribe los WebP, `huecos.json` y el bloque `camara:ini … camara:fin` de `portada.css`.
  Si se mueve la cámara hay que repetirlo: sin eso el texto deja de caer en la página.
- **Capas** (`capas.py`). `node impresos.js` pinta la hoja, la nota y la tarjeta. La web no lleva los
  fotogramas: mueve piezas sueltas con la misma cámara y las mismas poses, escritas en
  `assets/landing/portada/capas-escena.js` (si cambia `capas.py`, cambia ese fichero). Hacen falta la mesa
  y cuatro fotogramas:

      python capas.py f_c 2200 64 base
      for n in 1 3 12 30 36; do python capas.py f_c 2200 44 lote:$n:$n; done
      node capas-a-web.js . f_c
      node capas-piezas.js ./f_c_NN.png

  `capas-piezas.js` imprime el sitio del rotulador (`ROTULADOR`), y `frase*.json` es `FRASE`.
  Para ver un instante suelto: `python capas.py x 900 12 0.1,0.58,1`.
