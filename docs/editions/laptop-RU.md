[English](laptop.md)　/　**Русский**　·　[Zero G Diary](../../README-RU.md)　·　[UE5](ue5-RU.md)

# Laptop Edition · 1.8.0-rc.4

**Linux x86-64  ·  AppImage  ·  WebGL 2**　/　[GitHub Release](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/tag/laptop-1.8.0-rc.4)

Исследуйте станцию в исходном симуляторе на Three.js. Эта версия подойдёт для встроенной графики и для проверки изменений прямо в браузере.

![Вид станции в браузере из открытой версии на WebGL](../media/web-overview.png)

### AppImage · [Скачать · 497 МиБ](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/laptop-1.8.0-rc.4/orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage)

В папке с загрузкой проверьте контрольную сумму. Продолжайте только при совпадении.

```bash
printf '%s  %s\n' '81267a29f25109b5b52fa0fcfade4aad1fabc4cf39f18e51527255f450b47b44' 'orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage' | sha256sum -c -
```

```bash
chmod +x orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage
./orbital-station-aurora-1.8.0-rc.4-x86_64.AppImage
```

## Запуск в браузере · WebGL 2

Исходный код этого поколения открыт. Установите Node.js 22.12+ и npm, затем выполните команды в терминале. Откройте локальный адрес, который покажет Vite. При наличии зависимостей Electron можно также выполнить `npm run desktop`.

```bash
git clone --depth 1 https://github.com/kenjaweallangels-gif/zero-g-diary.git
cd zero-g-diary
npm ci
npm run dev
```

![Наружный вид в открытой веб-версии](../media/web-eva.png)

## Что попробовать

Найдите силуэт станции на фоне освещённой стороны Земли. Смените ракурс и сравните края солнечных батарей. Если детали пропали, укажите ракурс, время, видеокарту и браузер. Кадры на странице сняты в открытой веб-версии. Фиксированный выпуск AppImage может отличаться от текущих исходников.

AppImage сохраняет исходную планировку станции. Функции версии Unreal в него не входят. В имени файла осталось прежнее название Aurora. Установщиков для Windows и macOS в выпуске нет.

[SHA256SUMS.txt](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/laptop-1.8.0-rc.4/SHA256SUMS.txt) · [Сообщить об ошибке](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Как помочь](../../CONTRIBUTING-RU.md)
