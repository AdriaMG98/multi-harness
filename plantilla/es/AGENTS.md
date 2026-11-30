# AGENTS.md

<!--
  Plantilla. Claude Code, Codex, OpenCode y Hermes leen este mismo fichero.
  Escribe reglas que valgan en CUALQUIER arnés; lo que solo aplica a uno va en su
  adaptador (claude-code/CLAUDE.md, hermes/bloque-soul.md).
  Que sea corto: cada línea se paga en cada sesión. Enlaza ficheros largos en vez de
  pegarlos. Borra estos comentarios al terminar.
-->

## Quién soy y en qué trabajo

<!-- Dos o tres líneas: tu rol, qué construyes, el stack que más usas. -->
- Soy …, y trabajo en …
- Casi todo mi código es … (lenguajes, frameworks).
- Idioma de trabajo: … (identificadores y términos técnicos, en su idioma original).

## Cómo trabajar conmigo

- Lee antes de escribir: mira el código que ya existe y sigue sus convenciones.
- Para algo que no sea trivial, propón un plan corto y espera mi OK antes de cambiar código.
- Verifica antes de decir «hecho»: ejecuta los tests o el comando que lo demuestra y
  enseña la salida. Si algo no se ha podido verificar, dilo.
- Si un arreglo es un parche, di cuál es la causa de fondo.

## Siempre

- **Secretos:** nunca leas, imprimas ni commitees ficheros `.env`, claves ni credenciales.
- **Pregunta antes** de cualquier cosa que salga de la máquina o no se pueda deshacer:
  push a la rama principal, force-push, desplegar, borrar fuera de carpetas temporales,
  enviar mensajes o gastar dinero.
- **Sin sorpresas:** no instales paquetes globales ni cambies la configuración del
  sistema sin preguntar.

## Dónde está cada cosa

<!-- Rutas que el agente debe conocer: carpeta de proyectos, notas, docs, scripts. -->
- Proyectos: `~/code/…`
- Notas y decisiones: `…`

## Skills

Los procedimientos reutilizables viven en `skills/<nombre>/SKILL.md`, junto a este
fichero; todos los arneses que admiten skills ven las mismas.
