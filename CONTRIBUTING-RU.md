[English](CONTRIBUTING.md)　/　**Русский**　·　[Zero G Diary](README-RU.md)

# Первое изменение в проекте

Начните с небольшого вопроса, ответ на который можно проверить. Например, насколько упадёт скорость после толчка в разреженном воздухе? Это можно измерить на открытом ядре ещё до запуска 3D-сцены.

| Задача | Начните здесь | Проверка |
|---|---|---|
| Движение и сопротивление | [FlightCore.h](ue5/Aurora/Source/Aurora/Public/FlightCore.h) | [flight-test.cpp](ue5/tests/flight-test.cpp) |
| Системы станции | [VectorEnvironment.h](ue5/Aurora/Source/Aurora/Public/VectorEnvironment.h) | [vector-test.cpp](ue5/tests/vector-test.cpp) |
| Орбита и камера | [Orbit.js](src/core/Orbit.js) · [Renderer.js](src/core/Renderer.js) | [astro-test.mjs](tools/astro-test.mjs) + снимок сцены |
| Сюжетная логика | [NarrativeCore.h](ue5/Aurora/Source/Aurora/Public/NarrativeCore.h) | [narrative-test.cpp](ue5/tests/narrative-test.cpp) |

Для отправки изменений создайте форк и клонируйте его. Для знакомства достаточно следующей команды. Дальше запускайте команды из корня проекта.

```bash
git clone --depth 1 https://github.com/kenjaweallangels-gif/zero-g-diary.git
cd zero-g-diary
```

## CPP

**C++17 · CMake 3.16+ · GCC / Clang / MSVC**　Без зависимостей от Unreal.

```bash
cmake -S ue5 -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --parallel 2
ctest --test-dir build -C Release --output-on-failure
./build/drift-demo
```

Для сборки Visual Studio с несколькими конфигурациями последняя команда будет `.\build\Release\drift-demo.exe`.

Ожидайте 15 пройденных наборов тестов и семь строк данных CSV с заголовком. Последняя строка `60,2.000000,1.639338,1.388880`.

**Попробуйте сами.** В [drift.cpp](ue5/examples/drift.cpp) замените только среднее давление с 50,6625 на 25,33125 кПа и переименуйте соответствующий столбец CSV. Пересоберите пример. Через 60 секунд средняя колонка должна показать скорость ближе к 2 м/с. Две другие колонки сохранят свои значения. Для полезного PR добавьте тест этого соотношения и сохраните воспроизводимость исходного примера.

![Скорость после толчка при трёх значениях давления](docs/media/drift-ru.svg)

### Экваториальный лифт

[Эксперимент с выгрузкой CSV](docs/experiments/lift-ru.md) собирается той же командой. Для расчёта движения начните с [lift.cpp](ue5/examples/lift.cpp), для проверки перемещений по салону с [equator-walk.cpp](ue5/tests/equator-walk.cpp), для местного горизонта с [equator-sky.cpp](ue5/tests/equator-sky.cpp). В предложении по физике укажите начальные условия, единицы измерения и пример, в котором текущая модель ошибается.

## Web

**Node.js 22.12+ · npm · WebGL 2**

```bash
npm ci
npm test
npm run build
npm run dev
```

Откройте локальный адрес, который напечатает Vite. До и после визуального изменения зафиксируйте одинаковые камеру, время симуляции, разрешение и качество. Оболочка Electron находится в [desktop](desktop). В браузере может отображаться внутренний номер этапа из [release-plan.json](docs/release/release-plan.json). Для скачанной версии укажите тег релиза, для сборки из исходников — коммит.

## Как отправить изменения

1. Выберите [задачу](https://github.com/kenjaweallangels-gif/zero-g-diary/issues) или [предложите опыт](https://github.com/kenjaweallangels-gif/zero-g-diary/issues/new?template=experiment.md). Опишите начальные условия, единицы измерения и контрольный случай.
2. Отведите каждой задаче отдельную ветку. Пишите код, комментарии и коммиты по-английски. Обновляйте руководства на обоих языках. Игровые надписи пишите по-русски.
3. Проверьте изменённый сценарий. Укажите команды, результат и ограничения. Для новых материалов укажите источник, автора и условия распространения. Исключите установщики, файлы движка, ключи, личные журналы и каталоги сборки.
4. Откройте pull request в ветку `main`. Проверьте [результаты CI](https://github.com/kenjaweallangels-gif/zero-g-diary/actions/workflows/ci.yml). CI тестирует C++ и веб-сборку. Запуск отдельного приложения Unreal в эту проверку не входит.

[Правила общения](CODE_OF_CONDUCT.md) · [Сообщения об уязвимостях](SECURITY.md) · [ISC](LICENSE) · [Источники](THIRD-PARTY-NOTICES.md)
