<p align="center"><img src="desktop/renderer/mark.svg" width="76" alt="AI声记"></p>

# AI声记

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-Hant.md) · [日本語](README.ja.md) · **Español**

**Convierte cada conversación en acciones concretas.**

AI声记 es una aplicación gratuita y de código abierto para grabar reuniones y entrevistas. Puedes escuchar el audio, corregir la transcripción por hablante y elegir un modelo de IA para resumir las decisiones, los responsables y los plazos. **Las grabaciones y las notas se guardan en tu dispositivo. Puedes empezar sin crear una cuenta.**

[Escritorio](desktop/README.md) · [Android](android/README.md) · [Miniprograma de WeChat](miniprogram/README.md) · [Servidor propio](server/README.md) · [Privacidad](docs/PRIVACY.md) · [Licencia MIT](LICENSE)

![Grabación de una reunión sobre una feria del libro, con la forma de onda, el cambio de sede y dos tareas](docs/screenshots/summary.png)

*Las capturas muestran la aplicación para macOS con una reunión ficticia. Los enlaces de idioma cambian la documentación. La interfaz de la aplicación está en chino simplificado.*

## Importa una grabación

En el escritorio, pulsa **导入录音** o arrastra un archivo a la ventana. También puedes usar **⌘O** en macOS o **Ctrl+O** en Windows. En Android, toca **导入录音** junto al botón de grabación. La aplicación guarda una copia local, crea una nota con el nombre del archivo y comienza a transcribir. El archivo original se conserva aunque borres la nota.

Importa un archivo a la vez, de hasta **60 minutos**. La versión de escritorio admite MP3, WAV, M4A, AAC, FLAC, OGG, Opus y WebM de hasta 256 MiB. Los códecs disponibles dependen del dispositivo. En WeChat, selecciona un archivo MP3, M4A, AAC o WAV de hasta 50 MiB desde un chat. Escúchalo y escribe o pega la transcripción para generar el resumen.

## Comprueba una decisión en el audio

«¿Los voluntarios siguen llegando a las nueve?». En la reunión, el equipo adelanta la llegada de los voluntarios a las **8:30** y mantiene la apertura de la feria a las **9:30**. Busca «春季书展» y desplázate por la forma de onda hasta 00:34 y 00:58 para confirmar los dos horarios.

| Encuentra la reunión | Revisa quién dijo qué |
| --- | --- |
| ![La búsqueda por título y el intervalo de fechas reducen la lista a tres grabaciones](docs/screenshots/filter.png) | ![Transcripción editable con marcas de tiempo y tres hablantes identificados como A, B y C](docs/screenshots/transcript.png) |
| Combina la búsqueda por título o texto completo con un intervalo de fechas. Puedes cambiar el título y añadir observaciones que se quedan fuera de la solicitud de resumen. | Escucha cada fragmento para corregir nombres, cifras o etiquetas de hablante. La aplicación guarda los cambios antes de generar el resumen. |

## Transcribe en tu dispositivo y elige dónde generar el resumen

En escritorio y Android, abre **Ajustes → Transcripción → Varios hablantes** (设置 → 语音转写 → 多人对话). Elige un paquete de modelos y una fuente de descarga. Puedes dejar que la aplicación estime cuántas personas hablan o indicar entre 2 y 10. Las etiquetas A, B y C se asignan por orden de intervención en cada grabación. Conviene revisar los pasajes en los que se solapan las voces.

<details>
<summary>Ver los modelos y las fuentes de descarga</summary>

![Configuración con el paquete recomendado para chino, ModelScope y GitHub y tres hablantes](docs/screenshots/speakers.png)

El paquete recomendado para chino ocupa unos 104 MiB y la versión ligera unos 93 MiB. Las fuentes dependen del [paquete](desktop/lib/dialogue-data/dialogue.json). La selección se aplica a las grabaciones nuevas. Guarda una copia de tus correcciones antes de volver a transcribir una grabación anterior.

</details>

Para los resúmenes, abre **Ajustes → Resumen con IA** (设置 → 智能总结). Añade una conexión compatible con OpenAI, introduce la URL base y la clave de API y añade los identificadores de los modelos. Cada conexión tiene su propio modelo predeterminado. Todas comparten las instrucciones del resumen.

| Gestiona las conexiones | Añade varios modelos a una conexión |
| --- | --- |
| ![Conexiones del equipo y de uso personal con el modelo predeterminado marcado](docs/screenshots/models.png) | ![Editor de una conexión con tres modelos y una clave oculta](docs/screenshots/model-editor.png) |

En **Este resumen** (本次总结) puedes cambiar de conexión o modelo sin modificar los valores predeterminados. Al generar el resumen, la transcripción editada se envía solo al servicio elegido. El mismo modelo procesa cada fragmento y los combina. Si falla, la aplicación no envía el texto a otro servicio. Para recibir resúmenes en español, cambia el idioma de salida en las instrucciones compartidas.

## Elige una plataforma

| Plataforma | Transcripción | Uso |
| --- | --- | --- |
| [macOS / Windows](desktop/README.md) | Whisper o reconocimiento local con separación de hablantes | ⌘R / Ctrl+R inicia o detiene la grabación. ⌘F / Ctrl+F abre la búsqueda. |
| [Android](android/README.md) | Vosk o reconocimiento local con separación de hablantes | Mantén la aplicación en primer plano. Hasta 60 minutos por grabación. |
| [Miniprograma de WeChat](miniprogram/README.md) | WeChat procesa la voz mediante su complemento | Hasta 60 segundos por grabación. Si el complemento no está disponible, puedes pegar el texto. |

Los modelos locales se descargan la primera vez que los usas. Si inicias sesión, se sincronizan las conexiones, las claves de API y las instrucciones, cifradas en tu dispositivo. El [servidor de sincronización](server/README.md) no recibe grabaciones, transcripciones ni resúmenes. Las cuentas de un mismo dispositivo comparten las notas locales. Consulta la [guía de privacidad](docs/PRIVACY.md).

## Ejecuta la aplicación de escritorio

Instala Git y Node.js 24 y ejecuta estos comandos.

```bash
git clone https://github.com/aa24615/ai-voice-note.git
cd ai-voice-note/desktop
npm ci
npm start
```

Concede acceso al micrófono, pulsa **开始录音**, di unas palabras y detén la grabación. Para transcribir basta con el modelo de voz. Si quieres sincronizar los ajustes, instala el [servidor](server/README.md) y sustituye la URL de ejemplo en la aplicación.

## Desarrollo y distribución

[Producto](docs/SPEC.md) · [Desarrollo](docs/DEVELOPMENT.md) · [Clientes](docs/CLIENT.md) · [API](docs/API.md) · [Cifrado](docs/CRYPTO.md) · [Compilación y publicación](docs/PACKAGING.md)

Las versiones de macOS y Windows comparten el código de Electron. Android usa Kotlin y Jetpack Compose. El miniprograma de WeChat es nativo y el servidor de sincronización opcional usa Node.js.

Ejecuta las pruebas de compatibilidad y de versiones desde la raíz del repositorio.

```bash
node --test shared/contract.test.js scripts/official-files.test.js scripts/apply-client-version.test.mjs
sh scripts/test-next-version.sh
```

Para incluir el servidor de sincronización en la compilación, sustituye el dominio de ejemplo por el tuyo.

```bash
node scripts/set-official-server.mjs https://api.your-domain.example
```

[GitHub Actions](https://github.com/aa24615/ai-voice-note/actions/workflows/release.yml) y [CNB](https://cnb.cool/zyan2026/ai-tingji) permiten publicar cada cliente por separado. [Genera los instaladores](https://github.com/aa24615/ai-voice-note/actions/workflows/desktop.yml) de Windows x64, macOS ARM64 o ambos y descárgalos desde **Artifacts**. Para publicarlos, selecciona `client=desktop` y configura `desktop_target` en el flujo de publicación. Mantén las claves de firma y el historial que las contiene fuera de los repositorios públicos.

El proyecto se distribuye con la [licencia MIT](LICENSE). Conserva los avisos de derechos de autor y de licencia al distribuir el programa o partes sustanciales del mismo. Los [componentes de terceros, modelos y servicios](docs/OPEN_SOURCE.md) tienen sus propias condiciones. Consulta la [guía de contribución](CONTRIBUTING.md).
