---
title: Building Apache Superset Home Setup
author: Konrad Zdeb
date: 2026-04-30
slug: building-apache-superset-home-setup
categories:
  - Data Engineering and BI
tags:
  - Apache Superset
  - PostgreSQL
  - Home Lab
draft: false
---

![Apache Superset chart editor showing a stacked area chart for synthetic transaction data](images/apache-superset-chart-editor.png)

## Background

I was recently asked to help, pro bono, with analysing some life science data. From the outset I expected a steady stream of feedback along the lines of _can you show this like that_, and that prospect pulled me back to my early career days working as a researcher and analyst for various outfits. What those years taught me is that the bottleneck is rarely the analysis itself; it is the loop of sharing a result, hearing how someone would prefer to see it, and turning that around quickly. A small, self-service tool that lets people poke at the data themselves removes most of that friction.

So the goal here is deliberately narrow: run a lightweight instance of Apache Superset on a Debian laptop, let a handful of users on the local network upload their own CSV files, and give them enough to build basic dashboards without my involvement. Setting this up turned out to be surprisingly straightforward.

This is not a production setup, and it does not pretend to be. It is a pragmatic, LAN-only system that delivers most of the value with very little overhead. The approach mirrors how I tend to structure quick technical experiments: keep the dependencies simple, validate each step before moving on, and only harden the parts that genuinely need it.

---

## Architecture

The setup is intentionally minimal. Every choice below errs towards the smallest thing that works:

| Component    | Choice                     |
| :----------- | :------------------------- |
| BI tool      | Apache Superset            |
| Metadata DB  | PostgreSQL                 |
| Data storage | PostgreSQL (same instance) |
| Runtime      | Python virtual environment |
| Access       | Local network only         |

No Docker, no orchestration, no reverse proxy — just enough to get a working system that I can reason about end to end. Using a single PostgreSQL instance for both Superset's metadata and the uploaded datasets keeps the moving parts to a minimum, which matters more than tidiness on a machine that is only ever reached from the LAN.

---

## System Setup

Starting from a fresh Debian machine, the first job is to install the build toolchain and the libraries Superset's Python dependencies compile against, alongside PostgreSQL and Redis:

```bash
sudo apt update -y -V
sudo apt install -y -V \
  build-essential \
  libssl-dev \
  libffi-dev \
  python3-dev \
  python3-venv \
  python3-pip \
  libpq-dev \
  postgresql \
  redis-server
```

PostgreSQL serves double duty here, holding both Superset's own metadata and the datasets people upload. Redis is not strictly required for a setup this small, but it is cheap to have in place for caching and async queries should the workload grow.

---

## Database Configuration

Superset needs a login for its own metadata. Anyone using SQL Lab can issue queries with the privileges of the database connection I give them. I would keep the two logins separate, even on a single laptop.

On a fresh PostgreSQL 15 or later installation, open `psql` as the database administrator.

```bash
sudo -u postgres psql
```

Run the following in `psql`, choosing a different password at each prompt.

```text
CREATE ROLE superset_user LOGIN;
\password superset_user
CREATE ROLE analytics_user LOGIN;
\password analytics_user
CREATE DATABASE superset OWNER superset_user;
\connect superset
CREATE SCHEMA analytics AUTHORIZATION analytics_user;
\quit
```

The easily missed step is `\connect superset`. Creating a database leaves you connected to the previous one. Any [schema](https://www.postgresql.org/docs/current/ddl-schemas.html) you create at that point ends up in the wrong database.

On a fresh installation the database owner can create tables in `public`. The second login owns the `analytics` schema for uploads. If you are reusing an older database, check its existing schema and table privileges first.

---

## Superset Installation

Check the [Superset installation notes](https://superset.apache.org/docs/installation/pypi/) for supported Python versions before creating the virtual environment. I also pull in `psycopg2-binary` so SQLAlchemy can talk to PostgreSQL:

```bash
mkdir -p ~/superset
cd ~/superset
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip setuptools wheel
pip install apache-superset psycopg2-binary
```

Superset reads its configuration from a `superset_config.py` file. At a minimum it needs to know where its metadata database lives and a secret key for signing sessions:

```python
SQLALCHEMY_DATABASE_URI = "postgresql://superset_user:<url-encoded-password>@localhost/superset"
SECRET_KEY = "***"
```

Replace both placeholders. URL-encode any special characters in the database password and generate a secret key with `openssl rand -base64 42`. Keep the configuration file private. The key is also used to encrypt stored connection credentials, so keep a secure copy for restores.

With the config in place, initialise the metadata database and create the administrator account.

```bash
export FLASK_APP=superset
export SUPERSET_CONFIG_PATH=~/superset/superset_config.py
superset db upgrade
superset fab create-admin
superset init
```

---

## Running Superset (properly)

I use the built-in development server for a quick smoke test. For several people sharing the instance I use Gunicorn with gevent workers.

```bash
pip install gunicorn gevent
```

Before binding to all interfaces, apply the [network restrictions](#network-access) below. For a local test use `127.0.0.1:8088`. For LAN access I used four workers.

```bash
gunicorn \
  --workers 4 \
  --worker-class gevent \
  --bind 0.0.0.0:8088 \
  "superset.app:create_app()"
```

At this point Superset is reachable from any machine on the network at:

```text
http://<machine-ip>:8088
```

Running it by hand is fine for testing, but it dies the moment the terminal closes or the laptop reboots. The next step makes it survive both.

---

## Systemd Service

Wrapping the Gunicorn command in a systemd unit makes Superset start on boot, restart if it crashes, and start after the PostgreSQL and Redis units when they are scheduled together. The ordering alone does not guarantee that either service is ready to accept connections. Adjust the `User` and paths to match your own account:

```bash
sudo nvim /etc/systemd/system/superset.service
```

```ini
[Unit]
Description=Apache Superset
After=network.target postgresql.service redis-server.service

[Service]
User=jan
WorkingDirectory=/home/jan/superset
Environment="SUPERSET_CONFIG_PATH=/home/jan/superset/superset_config.py"
ExecStart=/home/jan/superset/venv/bin/gunicorn --workers 4 --worker-class gevent --bind 0.0.0.0:8088 "superset.app:create_app()"
Restart=always

[Install]
WantedBy=multi-user.target
```

Reload systemd so it picks up the new unit, then enable and start it:

```bash
sudo systemctl daemon-reload
sudo systemctl enable superset
sudo systemctl start superset
```

`systemctl status superset` and `journalctl -u superset -f` are then the two commands worth remembering whenever something misbehaves.

---

## Network Access

Binding to `0.0.0.0:8088` means Superset listens on every interface, which is convenient but worth fencing in. Even on a home network I would rather the service be unreachable from anything outside the local subnet, so I use `ufw` to restrict incoming connections. Check existing rules first. If you administer the laptop remotely, allow your management connection before enabling the firewall.

```bash
sudo apt install -y ufw
sudo ufw default deny incoming
sudo ufw allow from 192.168.50.0/24 to any port 8088 proto tcp
sudo ufw enable
```

Substitute your own subnet for `192.168.50.0/24` and check the active rules with `sudo ufw status verbose`. A subnet rule limits who can connect. Anyone able to observe unencrypted HTTP traffic may still see credentials or data.

---

## Adding Data

Superset will not expose a database until you tell it to, and CSV uploads are off by default for good reason — they let any authorised user write tables into your warehouse. Both are enabled through the same connection settings:

1. Add a PostgreSQL connection to the `superset` database using `analytics_user`. Keep the metadata credentials out of SQL Lab.
2. Under that connection's advanced settings, tick **Allow file uploads to database** and set the target schema (I use a dedicated `analytics` schema rather than `public`, so uploaded data stays separate from Superset's own tables).

Users can then choose the CSV upload option, pick the connection and destination schema, and supply a table name. I would test this with an ordinary user account before handing it over.

---

## Data Modelling

I check the inferred column types after uploading a CSV. Suppose the file contains a column called `date` with ISO dates stored as text, and an `amount` column. A virtual dataset in SQL Lab can expose the date to Superset as a date.

```sql
SELECT "date"::date AS transaction_date, amount
FROM analytics.sample_transactions;
```

What if two transactions have the same date and amount? They may well be two separate purchases. I would retain the transaction ID supplied by the source wherever possible.

An earlier version of this article used `row_number() OVER ()` for this purpose. That gives each row a number within one result. [PostgreSQL makes no guarantee about the order](https://www.postgresql.org/docs/current/tutorial-window.html) here. Even with an explicit sort, inserting an earlier transaction can change all subsequent numbers.

If the file has no key and I need to refer back to individual rows, I can add a column once to the uploaded table. Run this as the table owner in PostgreSQL, assuming the table has no primary key yet.

```sql
ALTER TABLE analytics.sample_transactions
    ADD COLUMN transaction_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY;
```

The [identity column](https://www.postgresql.org/docs/current/ddl-identity-columns.html) supplies the values and the primary key enforces uniqueness. I can now include `transaction_id` in the virtual dataset. The values stay with the stored rows. Dropping and recreating the table on the next upload loses that association, so matching purchases across extracts still requires a key from the source.

---

## Visualisation Notes

The one conceptual hurdle worth flagging is aggregation grain. Superset charts can behave in surprising ways if the data is aggregated too early, because some visualisations need the underlying distribution rather than a summary statistic.

Box plots are the clearest example: they need the raw values to compute quartiles and whiskers, so feeding them an `AVG(amount)` collapses the very spread they are meant to show. The fix is to be deliberate about grain — keep the dataset at row level where the chart needs the distribution, and aggregate to a controlled grain such as per day only where a summary is genuinely what you want. If a chart requires a grouping column, grouping by transaction ID preserves separate purchases even when the amounts are identical.

---

## Users and Permissions

Users are created through the UI under **Settings → List Users**. For the people sharing this instance I assign two built-in roles rather than the catch-all Admin:

- **Alpha** gives broad access to data sources and allows users to create and edit their own charts and dashboards.
- **sql_lab** gives access to the SQL editor.

I also need to grant access to the analytics database connection. The [Superset permissions guide](https://superset.apache.org/docs/security/) distinguishes permission to use SQL Lab from permission to query a particular database. For people who only need to view a dashboard, I'd start with Gamma and grant access to the relevant datasets.

---

## Backups

A single `pg_dump` covers the metadata, dashboards and uploaded tables in this database. Back up the PostgreSQL roles, Superset configuration and secret key separately. For the database dump I use root's crontab.

```bash
sudo crontab -e
```

```cron
0 2 * * * (umask 077 && sudo -u postgres pg_dump superset > /var/backups/superset_$(date +\%F).sql)
```

The `%F` is escaped because cron treats a bare `%` as a newline. It is worth confirming the `/var/backups` directory exists and, every so often, that the dumps actually restore — an untested backup is only a hopeful one.

---

## Observations

A few things stood out by the time the setup had settled into daily use:

- Superset is powerful but firmly UI-driven, and SQL Lab is the escape hatch that makes it workable — most of the real shaping of data happened there.
- PostgreSQL permissions were by far the most common failure point, and the schema-level grants in particular caused the only genuinely confusing error of the whole exercise.
- Charts reward an understanding of aggregation behaviour; getting the grain right up front saved more time than any other single decision.
- Systemd and Gunicorn together turned a fragile, terminal-bound process into something stable enough that I stopped thinking about it.

---

## What I Did Not Do

It is worth being explicit about what I left out, since the omissions are choices rather than oversights:

- **Docker** — a single laptop with one tenant does not need containerisation, and a virtual environment is easier to inspect and tear down.
- **A reverse proxy (nginx)** — there is nothing in front of Gunicorn to terminate or route, because nothing needs to be.
- **HTTPS** — I used HTTP for this local experiment. For sensitive data or a network shared with other users I would configure TLS before allowing logins.
- **External exposure** — the example is intended for a local subnet. I would also check other interfaces, firewall rules and port forwarding before relying on that boundary.

---

## Summary

What I took away from the process is how little it takes to stand up something genuinely useful. On a single Debian laptop the result gives a small group multi-user access, self-service CSV ingestion, SQL exploration, and dashboard building — the whole feedback loop that used to slow this kind of work down, now handled by the people closest to the data.

It is not production-grade, and it does not try to be. As a lightweight environment for experimentation, personal analytics, or small shared use, though, it does everything I needed and nothing I did not. As with most tooling setups, the goal was never completeness but sufficiency — and on that measure it has more than earned its place.
