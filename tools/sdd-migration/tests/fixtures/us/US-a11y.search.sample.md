<a id="us-a11y.search.sample"></a>
# US-a11y.search.sample: Поиск с клавиатуры

```gherkin
@US-a11y.search.sample @accessibility
Feature: US-a11y.search.sample Поиск с клавиатуры

  Scenario: Пользователь ищет с клавиатуры
    Given пользователь использует screen reader
    When пользователь вводит запрос "класс"
    Then результаты доступны с клавиатуры
```
