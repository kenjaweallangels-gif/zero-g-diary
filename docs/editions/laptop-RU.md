[English](laptop.md) · **Русский** · [Zero G Diary](../../README-RU.md) · [UE5](ue5-RU.md)

# Laptop Edition · 1.8.0-rc.4

**Linux x86-64 · WebGL 2 · Интерфейс преимущественно на русском**

Готовая версия для ноутбуков и ПК со встроенной графикой. Запускается из одного файла. Название Aurora в имени файла сохранилось от первой версии проекта.

## Установка и запуск

Откройте терминал в папке с загрузкой. Первая команда проверяет SHA-256. Продолжайте только при успешной проверке.

### Запустить AppImage

[Скачать AppImage · 497 МиБ](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/laptop-1.8.0-rc.4/orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage)

```bash
printf '%s  %s\n' '81267a29f25109b5b52fa0fcfade4aad1fabc4cf39f18e51527255f450b47b44' 'orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage' | sha256sum -c -
```

```bash
chmod +x orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage
./orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage
```

![Открытая версия WebGL. Вид на станцию с орбиты.](../media/web-overview.png)

## Первые минуты на станции

1. Осмотритесь мышью. Клавиши **W A S D** задают направление движения.
2. Подплывите к поручню. Когда появится подсказка, нажмите **G**, чтобы ухватиться, затем **Пробел**, чтобы оттолкнуться. Проследите, как долго продолжается движение без нового толчка.
3. Нажмите **F7** для свободного обзора. Нажмите **F7** ещё раз, чтобы вернуться к персонажу. Клавиша **H** открывает подсказки.

![Модули и ферма станции в открытой версии WebGL](../media/web-eva.png)

Оба снимка сделаны в веб-версии проекта. [Запуск из исходников](../../CONTRIBUTING-RU.md#web) пригодится, если вы хотите менять сцену и сразу видеть результат в браузере.

[Страница выпуска](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/tag/laptop-1.8.0-rc.4) · [SHA256SUMS.txt](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/laptop-1.8.0-rc.4/SHA256SUMS.txt) · [Сообщить об ошибке](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Как помочь](../../CONTRIBUTING-RU.md)
