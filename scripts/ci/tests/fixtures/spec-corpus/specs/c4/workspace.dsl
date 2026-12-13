// C4 fixture: Orders API.
workspace "Orders" "Система заказов" {

    model {
        operator = person "Оператор" "Оформляет заказы"

        orders = softwareSystem "Orders" "Система заказов" {

            api = container "API" "HTTP API" "Go" {

                controller = component "Controller" "Оркестрация заказов" "Go"
                mdlClient = component "MDL gRPC Client" "Клиент mdl" "gRPC"
                appLifecycle = component "App Lifecycle" "Жизненный цикл" "Go"

                controller -> mdlClient "Команды и состояние" "gRPC"
                controller -> appLifecycle "Запускает сервер" "Go"
            }
        }
    }

    views {
        container orders "containers" {
            include *
            autoLayout lr
        }
    }
}
