---
title: Interactively Loading Shiny Modules
author: Konrad
date: '2018-11-24'
slug: interactive-module
categories:
  - Data Science and Analytics
tags:
  - R
  - Shiny
---

Suppose I have a Shiny application which lets me pick a variable and plot a histogram. Someone then asks if they could put a second histogram next to the first one. How about a third?

I could copy the code, change `variable` to `variable2`, `plot` to `plot2` and so on. The slightly more interesting question is whether I need to know in advance how many plots the user wants.

## Adding a module on demand

In this example each click on *Add a histogram* adds a variable selector and a plot. I want the user to be able to change the second plot without losing the settings on the first.

I've updated the example to use [`moduleServer()`](https://shiny.posit.co/r/articles/improve/modules/), available from Shiny 1.5.0. With Shiny installed, save the following as `app.R` in an empty directory and run `shiny::runApp()` from that directory.

```r
library(shiny)

histogramUI <- function(id) {
    ns <- NS(id)
    column(
        width = 6,
        selectInput(ns("variable"), "Variable", choices = names(mtcars)),
        plotOutput(ns("histogram"), height = "250px")
    )
}

histogramServer <- function(id) {
    moduleServer(id, function(input, output, session) {
        output$histogram <- renderPlot({
            variable <- req(input$variable)
            hist(mtcars[[variable]], xlab = variable, main = NULL)
        })
    })
}

ui <- fluidPage(
    actionButton("add", "Add a histogram"),
    fluidRow(id = "plots")
)

server <- function(input, output, session) {
    observeEvent(input$add, {
        id <- paste0("plot_", input$add)
        insertUI(selector = "#plots", where = "beforeEnd", ui = histogramUI(id))
        histogramServer(id)
    }, ignoreInit = TRUE)
}

shinyApp(ui, server)
```

## Why the first plot stays put

Click twice and select `hp` in the second panel. The first histogram should still show `mpg`. Add a third and both earlier selections should survive.

There are two things worth noticing here.

1. The value of the action button counts clicks. On the second click I pass `plot_2` to both functions. `NS()` gives the selector the ID `plot_2-variable` in the browser, while the corresponding server function can still refer to it as `input$variable`.
2. [`insertUI()`](https://shiny.posit.co/r/reference/shiny/latest/insertui.html) appends the new controls to the existing row. Rebuilding the whole row on each click would mean having to take care of the earlier selections as well.

In a business application I'd be inclined to put the data preparation outside the module. If I want three views of the same figures, there is very little merit in running the same expensive query three times within one session.

For a related example, my [nested modules project](https://github.com/konradzdeb/nestedModule) puts the summary and preview in separate tabs. There the number of tabs is known when the application starts. Here the user decides how many panels to create.
