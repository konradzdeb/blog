---
title: On Structuring Python Projects
author: Konrad Zdeb
date: '2022-03-16'
slug: python-project-structure
draft: false
categories:
  - Software Development
tags:
  - Python
---

A request to analyse a CSV file can be dealt with quite comfortably in a notebook. A request to repeat the exercise every Monday, for twelve different files, has a habit of arriving the following Friday.

At what point is it worth turning the analysis into a Python package?

## Types of projects

In business practice I find it useful to distinguish between a few types of project. The boundaries are fairly arbitrary. A notebook might be the starting point for all four.

| Project | What I want to be able to do |
| --- | --- |
| Analysis | Reproduce the figures and explain the assumptions. |
| Model | Apply the same transformations during training and prediction. |
| Tool | Let someone run the process without opening my editor. |
| Hybrid | Use the same calculations in a report, a model and an application. |

## Time horizon

How long am I going to live with this code? A few hours spent organising a one-off analysis may be difficult to justify. A few minutes spent checking a calculation which will appear in every monthly report is a fairly good investment.

![Illustration of how much project structure I would add as the time horizon increases](images/complexity_line.png)

The curve is illustrative. Most of the benefit comes fairly early on, when I separate the calculations from the code which reads the files and produces the report.

## File structure

Suppose we report the percentage of orders delivered on time. For the first report I might calculate it in a notebook. As soon as the same figure is required in a second report, I would move the calculation into a function and give it a test.

```text
delivery-report/
├── pyproject.toml
├── src/
│   └── delivery_report/
│       ├── __init__.py
│       └── metrics.py
└── tests/
    └── test_metrics.py
```

Leave `__init__.py` empty. In `src/delivery_report/metrics.py` the interesting case is a month in which no orders were due. Reporting 0% would suggest that every delivery was late.

```python
def on_time_percentage(on_time: int, due: int) -> float | None:
    if not 0 <= on_time <= due:
        raise ValueError("Expected 0 <= on_time <= due")
    if due == 0:
        return None
    return 100 * on_time / due
```

## Setting up the package

The original version of this article compared `setup.py` and `setup.cfg`. Both still turn up in setuptools projects. For a new package I use [`pyproject.toml`](https://packaging.python.org/en/latest/guides/writing-pyproject-toml/).

```toml
[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "delivery-report"
version = "0.1.0"
requires-python = ">=3.10"

[project.optional-dependencies]
test = ["pytest>=8"]

[tool.setuptools.packages.find]
where = ["src"]
```

The build backend packages the code in `src`. The calculation uses only Python itself. Anyone running the tests will also need `pytest`, hence the optional `test` dependency.

## Testing

In `tests/test_metrics.py` I want to distinguish a bad month from a quiet one and catch an impossible set of figures.

```python
import pytest

from delivery_report.metrics import on_time_percentage


def test_delivery_figures():
    assert on_time_percentage(9, 12) == 75
    assert on_time_percentage(0, 12) == 0
    assert on_time_percentage(0, 0) is None


def test_more_on_time_than_due():
    with pytest.raises(ValueError):
        on_time_percentage(13, 12)
```

From the directory containing `pyproject.toml`, using Python 3.10 or later on macOS or Linux, run the following.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[test]'
python -m pytest -q
```

The [editable installation](https://pip.pypa.io/en/stable/topics/local-project-installs/) lets me change the function and rerun the tests without reinstalling the package. I can import the same function in a notebook using that environment.

There is a question worth asking before going any further. If one month has one delivery and the next has a hundred, how should we calculate the percentage for the two months combined? I'd keep the counts in the data and call the function on their totals. Averaging the monthly percentages would give those two months equal weight. That is precisely the sort of decision I would like to make once, however many reports use the answer.
