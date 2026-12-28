[English](README.md)　/　**Русский**　 · 　[Все загрузки](https://github.com/kenjaweallangels-gif/zero-g-diary/releases)　 · 　[Как помочь](CONTRIBUTING-RU.md)　 · 　[Концепт-арт](docs/vision-RU.md)

# Zero G Diary

**Жизнь и эксперименты на орбитальной станции**

На орбите темнеет прямо во время работы. Доберитесь по поручням до лаборатории «Исток», посмотрите, как Земля уходит в тень, и измерьте, как меняется освещённость.

![Вид на «Исток» и Землю снаружи в WebGL](docs/media/web-eva.png)

[![CI](https://github.com/kenjaweallangels-gif/zero-g-diary/actions/workflows/ci.yml/badge.svg)](https://github.com/kenjaweallangels-gif/zero-g-diary/actions/workflows/ci.yml)　[ISC](LICENSE)　·　[Источники данных](THIRD-PARTY-NOTICES.md)　·　[Задачи](https://github.com/kenjaweallangels-gif/zero-g-diary/issues)

## С чего начать

У двух версий станции разная нумерация. Метка **Latest** на GitHub относится к версии для ноутбуков. Обе готовые сборки предназначены для Linux x86-64.

| Цель | Выберите | Что понадобится |
|---|---|---|
| Посетить «Меридиан» и поработать с фотометром | [**UE5 · 0.3.0-alpha.2**](docs/editions/ue5-RU.md) | Vulkan SM6 · DEB / TAR.GZ |
| Осмотреть станцию на ноутбуке | [**Laptop · 1.8.0-rc.4**](docs/editions/laptop-RU.md) | WebGL 2 · AppImage |
| Изменить сцену в браузере | [Three.js · Vite](CONTRIBUTING-RU.md#web) | Node.js 22.12+ · npm |
| Провести физический опыт | [C++17 · drift-demo](CONTRIBUTING-RU.md#cpp) | CMake 3.16+ · компилятор C++ |

Игровой интерфейс преимущественно на русском. Установщиков для Windows и macOS в этих выпусках нет.

| UE5 · Жилой модуль «Меридиан» | WebGL · Общий вид станции |
|---|---|
| [![Интерьер](docs/media/meridian.jpg)](docs/editions/ue5-RU.md) | [![Станция снаружи](docs/media/web-overview.png)](docs/editions/laptop-RU.md) |

## Один толчок, три значения давления

Оттолкнитесь со скоростью 2 м/с. Какой будет скорость через минуту? Ядро сравнивает вакуум и два значения давления воздуха при 21 °C. Без столкновений со стенами и новых толчков модель даёт **2,000 м/с** в вакууме и **1,389 м/с** в неподвижном воздухе при нормальном давлении. Эффективная площадь сопротивления оценочная.

![Скорость дрейфа по данным примера CSV](docs/media/drift-ru.svg)

График можно воспроизвести на Linux с Git, CMake и компилятором C++17. Редактор Unreal и видеокарта не нужны.

```bash
git clone --depth 1 https://github.com/kenjaweallangels-gif/zero-g-diary.git
cd zero-g-diary
cmake -S ue5 -B build
cmake --build build --parallel 2
ctest --test-dir build --output-on-failure
./build/drift-demo
```

[Пример](ue5/examples/drift.cpp)　·　[Модель сопротивления](ue5/Aurora/Source/Aurora/Public/FlightCore.h)　·　[Тесты](ue5/tests)　·　[Первый вклад](CONTRIBUTING-RU.md)

> **Что открыто?** В репозитории есть клиент WebGL и переносимый код симуляции C++17. UE5 распространяется в виде готового приложения. По этим исходникам собрать полный исполняемый файл Unreal нельзя.

## В разработке · «Исток-2»

В новом круглом зале стенды стоят вдоль стен. Один из опытов показывает, как капля растекается при контакте с фитилём в невесомости. Оба кадра сняты в рабочей версии. Новый зал и стенды с жидкостями пока не входят в опубликованные сборки.

| Испытательный зал | Вода и фитиль |
|---|---|
| ![Зал](docs/media/istok2-hall.png) | ![Опыт с фитилём](docs/media/istok2-wick.png) |

## За пределами симулятора

**«Сдвиг Кеплера»** — замысел сюжетной игры на той же станции. Когда два прибора противоречат друг другу, какому из них верить? Сценарий и тесты сюжетной логики открыты. Игровая кампания, кооператив и VR остаются в планах.

[![Лунный курьер · ранний концепт, созданный с помощью ИИ](docs/media/lunar-courier.png)](docs/vision-RU.md)

*Лунный курьер · концепт, созданный с помощью ИИ. Управляемой версии этого корабля в игре пока нет.*

[Галерея концептов](docs/vision-RU.md)　·　[Сюжет со спойлерами](docs/narrative/KEPLER-SHIFT-RU.md)　·　[План развития](ROADMAP-RU.md)　·　[Предложить опыт](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=experiment.md)

[English](README.md)　/　**Русский**　·　[Сообщить об ошибке](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=bug_report.md)　·　[Безопасность](SECURITY.md)
