# Итоговые диаграммы Nebula Messenger 1.5.0

Подготовлены 02.12.2026 по текущим исходникам. Каждый файл PNG является отдельным изображением; одноимённый `.drawio` открывается в diagrams.net и содержит редактируемые объекты.

## UML: пять разных типов

| Тип | Изображение | Редактируемый источник |
| --- | --- | --- |
| Варианты использования | [uml-use-case.png](uml-use-case.png) | [drawio](uml-use-case.drawio) |
| Классы предметной области | [uml-class.png](uml-class.png) | [drawio](uml-class.drawio) |
| Последовательность отправки | [uml-sequence.png](uml-sequence.png) | [drawio](uml-sequence.drawio) |
| Состояния сообщения | [uml-state.png](uml-state.png) | [drawio](uml-state.drawio) |
| Пакеты и файловая структура | [uml-package.png](uml-package.png) | [drawio](uml-package.drawio) |

Классы показывают ключевые сущности и выбранные связи; полный состав полей и ограничений находится в prisma/schema.prisma. Диаграмма состояний описывает жизненный цикл, а не отдельный enum БД. Последовательность отражает успешный путь; отказ доступа и повтор UUID раскрыты текстом отчёта и EPC.

## ARIS: три разных типа

| Тип | Изображение | Редактируемый источник |
| --- | --- | --- |
| Функциональное дерево | [aris-function-tree.png](aris-function-tree.png) | [drawio](aris-function-tree.drawio) |
| Событийная цепочка EPC | [aris-epc.png](aris-epc.png) | [drawio](aris-epc.drawio) |
| Окружение функции FAD | [aris-fad.png](aris-fad.png) | [drawio](aris-fad.drawio) |

Профиль оформления: функции зелёные и скруглённые, события розово-фиолетовые и шестиугольные, роль жёлтая, данные и системы голубые с разными формами. XOR показан кругом. Цвет не заменяет форму и подпись и не объявляется единственной допустимой палитрой всех продуктов ARIS.

Функциональное дерево показывает состав функций без временного порядка. EPC показывает чередование событий и функций с развилкой. FAD связывает одну функцию с ролью, системой и входными/выходными данными, а не дублирует временной процесс. На каждом рисунке ARIS есть легенда.

Дополнительно: [проектная архитектура](design-architecture.png) и её [источник](design-architecture.drawio). Это проектное представление, а не шестой тип итоговой UML.

Основание нотации: [OMG UML 2.5.1](https://www.omg.org/spec/UML/2.5.1), [ARIS EPC Cheat Sheet](https://ariscommunity.com/system/files/cs-aris-epc-en-24.pdf), [ARIS Method Manual](https://docs.aris.com/10.0.28.0/yaa-method-guide/en/Method-Manual.pdf). Подробные пояснения к каждой итоговой диаграмме включены в финальный отчёт.
