---
title: One Line Docker Commands
author: Konrad Zdeb
date: "2025-03-19"
slug: one-line-docker
categories:
  - Developer Tooling
tags:
  - python
  - docker
  - shell
---

![Executing Python command across multiple versions](images/ast_docker.png)

Setting up a robust data science development environment takes time, and it's a process that’s rarely ever finished. If you’re the type who likes to get the most out of your tools, you’ll likely enjoy tweaking, optimising, and layering your workspace with productivity enhancements. That might mean refining your Python setup to easily manage multiple language versions and dependencies, or expanding your text editor with plugins for linting, code suggestions, unit test execution, and CI/CD integration.

The only constant is that your environment is always evolving. I recently moved from `vim` to `nvim` and rewrote much of my VimL-based configuration in Lua—something I’d never touched before. If you’re experimenting, learning, and building in parallel, having a clean way to isolate and test changes becomes invaluable.

## Managing tools without installing them

In most cases, I use Homebrew to manage system components on my machine, and it works well. But there are situations where installing something locally feels excessive—especially if I only need it temporarily.

## Solution

The examples below assume Docker is running. Each command starts a disposable container, so I can try several versions of Python without installing each interpreter locally.

## Example: Python AST across versions

Suppose you’re working with a simple Python script using the `ast` module, which allows you to parse and analyse Python code as an abstract syntax tree. This is commonly used in tools like linters or code formatters, but also in more advanced metaprogramming scenarios.

Here’s a minimal script that parses the assignment `x = 42` and checks whether the literal `42` is represented using `ast.Num`.

Intuitively, we might expect this to return `True`—after all, `42` is a number, and `ast.Num` seems appropriate. But that's not always the case.

Now we run it across various Python versions using Docker.

```python
import ast
print(type(ast.parse("x = 42").body[0].value) is ast.Num)
```

I saved the script as `/tmp/check_ast.py` and mounted it read-only in each container. These are the versions I used for the original comparison.

```bash
for version in 2.7 3.5 3.6 3.7 3.8 3.9 3.10 3.11 3.12 3.13; do
    echo "Python ${version}:"
    docker run --rm -v /tmp/check_ast.py:/check_ast.py:ro python:$version python /check_ast.py
done
```

``` text
## Python 2.7:
## True
## Python 3.5:
## True
## Python 3.6:
## True
## Python 3.7:
## True
## Python 3.8:
## False
## Python 3.9:
## False
## Python 3.10:
## False
## Python 3.11:
## False
## Python 3.12:
## /check_ast.py:2: DeprecationWarning: ast.Num is deprecated and will be removed in Python 3.14; use ast.Constant instead
##   print(type(ast.parse("x = 42").body[0].value) is ast.Num)
## False
## Python 3.13:
## False
## /check_ast.py:2: DeprecationWarning: ast.Num is deprecated and will be removed in Python 3.14; use ast.Constant instead
##   print(type(ast.parse("x = 42").body[0].value) is ast.Num)
```

The change in the output occurs at **Python 3.8**. From that release onwards [the parser uses `ast.Constant` for all constants](https://docs.python.org/3.13/library/ast.html#ast.Constant). For `42`, the exact type comparison therefore returns `False`.

There is a small trap here. On Python 3.13, `isinstance(node, ast.Num)` can still return `True` for that same node. Python retained a compatibility check until [3.14 removed `ast.Num`](https://docs.python.org/3.14/library/ast.html#ast.Constant). On 3.14 the original script raises `AttributeError`. To compare versions without referring to a class that may no longer exist, print the type directly.

```python
import ast

node = ast.parse("x = 42").body[0].value
print(type(node).__name__)
```

## Other interesting uses

I also use a disposable container when I want to try something in IPython with a particular version of Python.

```bash
docker run -it --rm python:3.13 bash -c "pip install ipython && ipython"
```

The other trick that I find useful in those scenarios is to install packages while in Python interactive session by calling `subprocess`, this can be easily achieved via running `subprocess` command pointing to `pip` as shown below:

```python
import subprocess
import sys
subprocess.run([sys.executable, "-m", "pip", "install", "pandas"], check=True)
import pandas as pd
print(pd.__version__)
```

## Summary

One-line Docker commands are a lightweight, repeatable, and isolated way to test and explore code across environments—without cluttering your system. They’re particularly useful when comparing behaviour across language versions or running quick experiments in tools you don’t use daily.
