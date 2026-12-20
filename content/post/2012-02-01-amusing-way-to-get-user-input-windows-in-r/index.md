---
title: Amusing way to get user input windows in R
author: Konrad
date: '2012-02-01'
slug: amusing-way-to-get-user-input-windows-in-r
categories:
  - Software Development
tags:
  - R
  - gui
---

How much of a user interface do I need to ask someone for a single number? For a small R script the [svDialogs package](https://cran.r-project.org/package=svDialogs) provides a convenient input box.

```r
user_figure <- svDialogs::dlg_input(
    message = "How many random values do you want?",
    default = "100"
)
```

The original Windows example used a slightly shorter prompt.

![Windows input box asking how many random values to generate, with 100 selected](images/untitled.png)

The user's answer is stored in `$res`. If I accept the default, I get a character string.

```r
user_figure$res
## [1] "100"
```

If I want to use it as a count, I still need to check that the user supplied a positive whole number before converting it to an integer.

The post was inspired by [a discussion on Stack Overflow](https://stackoverflow.com/a/33934374/1655567).
