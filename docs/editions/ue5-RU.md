[English](ue5.md)　/　**Русский**　·　[Zero G Diary](../../README-RU.md)　·　[Laptop Edition](laptop-RU.md)

# Unreal Engine 5 · 0.3.0-alpha.2

**Linux x86-64  ·  Vulkan SM6  ·  Ubuntu 24.04**　/　[GitHub Release](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/tag/ue5-0.3.0-alpha.2)

Загляните в жилой модуль «Меридиан», приглушите свет и посмотрите на Землю из «Истока». В альфе есть оптический фотометр и предварительная версия кабины H1.

![Жилой модуль «Меридиан» в UE5](../media/meridian.jpg)

### Ubuntu · [Скачать DEB · 1061 МиБ](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/zero-g-diary_0.3.0.alpha.2_amd64.deb)

В списке файлов GitHub перед «alpha» стоит точка. В исходном списке контрольных сумм на этом месте тильда. Сама сумма совпадает. Запустите проверку в папке с загрузкой и продолжайте только при совпадении.

```bash
printf '%s  %s\n' '6243f2199e4619a7efc50a026dd729d449a1799066d37e3a261c59ca144a293f' 'zero-g-diary_0.3.0.alpha.2_amd64.deb' | sha256sum -c -
```

```bash
sudo apt install ./zero-g-diary_0.3.0.alpha.2_amd64.deb
zero-g-diary
```

### Переносной вариант · [TAR.GZ · 1121 МиБ](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz)

Архив содержит ту же сборку. Его можно запустить без установки DEB. Сначала проверьте архив.

```bash
printf '%s  %s\n' '4577d9b76bb771fd8e9cc49aa231358b4bddce70ca19f62cbfa1a903b4996196' 'ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz' | sha256sum -c -
```

```bash
tar -xzf ZeroGDiary-0.3.0-alpha.2-linux-x64.tar.gz
cd ZeroGDiary-0.3.0-alpha.2-linux-x64
./Aurora.sh -SaveToUserDir -ResX=1920 -ResY=1080 -windowed
```

При желании установите для текущего пользователя из этой папки — `./install-linux.sh`. Удаление — `./uninstall-linux.sh`.

## Первое знакомство

В «Меридиане» нажмите **L** и проследите за светом на стенах. Поверните голову, включите паузу и вернитесь в игру. Если тело сместится относительно камеры, укажите отсек и направление поворота в отчёте. В «Истоке» попробуйте серию измерений фотометра длительностью 900 секунд.

| H1 | Исток |
|---|---|
| ![Кабина H1](../media/h1-cockpit.jpg) | ![Показания фотометра](../media/istok-photometer.jpg) |

## Что изменилось в альфе 2

- Исправили смещение тела при повороте головы. Автотесты включают поворот на 180° во время паузы.
- Для скрытых отсеков ограничили отрисовку света. Уменьшили разрешение теней внутри станции.
- На одной RTX 3060 при 1920 × 1080 медианное время работы видеокарты над кадром в «Меридиане» снизилось с 62,55 до 44,19 мс. В отдельной наружной сцене медиана составила 44,86 кадра/с. На другом ПК показатели могут отличаться.
- При подготовке выпуска прошли 1 140 проверок внутри приложения и семь наборов CTest. Замечания по положению тела и свету по-прежнему важны.

## Границы версии

Пакет запускается без редактора Unreal. В открытом репозитории есть переносимое ядро и тесты. Полный проект UE, свободный выход во все наружные зоны, полная ручная стыковка, новая лаборатория «Исток-2» и сюжетная кампания в этот выпуск не входят.

[SHA256SUMS.txt](https://github.com/kenjaweallangels-gif/zero-g-diary/releases/download/ue5-0.3.0-alpha.2/SHA256SUMS.txt) · [Сообщить об ошибке](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md) · [Как помочь](../../CONTRIBUTING-RU.md)
