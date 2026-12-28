[English](ue5.md) · **Русский** · [Zero G Diary](../../README-RU.md) · [Laptop Edition](laptop-RU.md)

# Unreal Engine 5 · 0.3.0-alpha.2

**Linux x86-64 · Vulkan SM6 · Проверено на Ubuntu 24.04 · Интерфейс преимущественно на русском**

Начните с жилого модуля «Меридиан», посетите оптическую стойку в «Истоке» и осмотрите кабину H1. Редактор Unreal Engine для запуска не требуется.

## Установка и запуск

Оба файла содержат одну сборку. Выберите один способ запуска. Откройте терминал в папке с загрузкой. Первая команда проверяет SHA-256. Продолжайте только при успешной проверке.

### Установить через APT

[Скачать DEB · 1061 МиБ](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/zero-g-diary_0.3.0.alpha.2_amd64.deb)

При установке появится ярлык в меню приложений. В файле SHA256SUMS.txt перед alpha стоит тильда. Команда ниже учитывает имя файла на GitHub с точкой.

```bash
printf '%s  %s\n' '6243f2199e4619a7efc50a026dd729d449a1799066d37e3a261c59ca144a293f' 'zero-g-diary_0.3.0.alpha.2_amd64.deb' | sha256sum -c -
```

```bash
sudo apt install ./zero-g-diary_0.3.0.alpha.2_amd64.deb
zero-g-diary
```

### Запустить без установки

[Скачать TAR.GZ · 1121 МиБ](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz)

Распакуйте архив в доступную для записи папку.

```bash
printf '%s  %s\n' '4577d9b76bb771fd8e9cc49aa231358b4bddce70ca19f62cbfa1a903b4996196' 'ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz' | sha256sum -c -
```

```bash
tar -xzf ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz
cd ZeroGDiary-0.3.0-alpha.2-linux-x64
./Aurora.sh -SaveToUserDir -ResX=1920 -ResY=1080 -windowed
```

После распаковки можно установить приложение для текущего пользователя командой `./install-linux.sh`. Для удаления такой установки используйте `./uninstall-linux.sh`.

![Жилой модуль «Меридиан»](../media/meridian.jpg)

## Первые минуты на станции

1. В «Меридиане» нажмите **L**. Обратите внимание, как меняется свет на стенах и у люков.
2. В «Истоке» подлетите к оптической стойке и по подсказке нажмите **E**, чтобы начать запись. Фотометр показывает освещённость у иллюминатора в люксах.
3. Дождитесь окончания серии длительностью 900 секунд игрового времени. Сравните график с видом на Землю. Форма кривой зависит от того, в какой точке орбиты началась запись.

<table>
  <tr>
    <th width="50%">Оптическая стойка</th>
    <th width="50%">Кабина H1</th>
  </tr>
  <tr>
    <td><img src="../media/istok-photometer.jpg" alt="График фотометра за 900 секунд"></td>
    <td><img src="../media/h1-cockpit.jpg" alt="Панель приборов H1"></td>
  </tr>
</table>

## Что изменилось в альфе 2

Исправлено смещение тела при повороте головы. Для снижения нагрузки игра отключает источники света в скрытых отсеках и использует менее детальные тени внутри станции.

На тестовом ПК с RTX 3060 при 1920 × 1080 медианное время обработки кадра видеокартой в «Меридиане» снизилось с 62,55 до 44,19 мс. Производительность зависит от отсека, настроек и оборудования.

[Страница выпуска](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/tag/ue5-0.3.0-alpha.2) · [SHA256SUMS.txt](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/SHA256SUMS.txt) · [Сообщить об ошибке](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Как помочь](../../CONTRIBUTING-RU.md)
