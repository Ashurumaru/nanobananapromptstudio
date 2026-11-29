# Оформление редактора

- `document.documentElement.dataset.studioTheme` принимает `reference`, `light` и `dark`. Если атрибут отсутствует, применяется `reference`.
- `document.documentElement.dataset.studioArt` принимает `on` и `off`. Если атрибут отсутствует, применяется `on`. Режим `off` скрывает иллюстрацию и освобождает её место. Пользовательские референсы остаются в брифе.
- Кнопку настроек можно разместить в `.studio-nav-actions` внутри боковой панели. На узких экранах контейнер занимает всю ширину, а история открывается кнопкой «Чаты».
- Общие цвета и шрифты объявлены в `editorial.css` как переменные `--studio-*`. Правила фокуса и адаптивной истории подключаются из `ux-review.css`.

## Иллюстрация

`assets/marble-ridge.webp` создана встроенным ImageGen специально для «Чёткого кадра». Локальный файл составляет 1060 × 1325 пикселей.

> Create an original photoreal fine-art editorial image for a Russian image-prompt studio, portrait 4:5. A monumental antique marble sculpture of a draped muse, three-quarter profile looking left, torso and head, dramatic hard lateral light from upper left, dark chiseled stone and fine cracks, on the right half. Jagged alpine black mountains across lower half, atmospheric muted lavender smoke toward lower left, pale limestone sky upper left and a pitch-black solar disk centered behind the sculpture's head. Fine analog grain, restrained monochrome, exceptionally sculptural detail, strong silhouette and layers, contemporary high-end museum editorial. Edge-to-edge image, no lettering, no graphic layout, no borders.
