<a id="us-editor.classes.sample"></a>
# US-editor.classes.sample: Создание класса с двумя родителями

```gherkin
@US-editor.classes.sample @UC-editor.classes.manage-class-lifecycle @P0 @ontology @class
Feature: US-editor.classes.sample Создание класса с двумя родителями

  Background:
    Given пользователь аутентифицирован как "Инженер знаний"
    And открыта онтология "TestOntology"

  Scenario: Создание класса
    Given существует класс "Animal"
    And существует класс "Pet"
    When пользователь создаёт класс "Cat"
    Then система создаёт класс "Cat"

  Scenario: Отклонение цикла
    Given существует класс "Dog" с родителем "Mammal"
    When пользователь пытается создать цикл
    Then система показывает ошибку "Cycle detected"
    And класс не создаётся
```
