# language: ru
# Приёмочный тест-кейс оформления заказа.
# Класс: to be

@TC-orders.create.submit @US-orders.create.submit @REQ-FR-orders.create.submit @P0
Функция: TC-orders.create.submit Проверка отправки заказа

  Предыстория:
    Дано клиент авторизован
    И корзина содержит товар «Кружка»

  @smoke @e2e
  Сценарий: Заказ создаётся через API
    Когда клиент отправляет POST /orders
    Тогда ответ 201 содержит номер заказа
    И событие OrderSubmitted опубликовано

  @negative
  Сценарий: Пустая корзина отклоняется
    Дано корзина пуста
    Когда клиент отправляет POST /orders
    Тогда ответ 400 содержит код «cart-empty»
