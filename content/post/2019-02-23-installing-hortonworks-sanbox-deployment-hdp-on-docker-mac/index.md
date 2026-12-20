---
title: Installing Hortonworks Sandbox on a Mac with Docker
author: Konrad
date: '2019-02-23'
slug: installing-hortonworks-sanbox-deployment-hdp-on-docker-mac
draft: false
categories:
  - Data Engineering and BI
tags:
  - docker
  - bash
---

> **Historical setup.** [Cloudera ended support for HDP 3.1](https://www.cloudera.com/services-and-support/support-lifecycle-policy.html) in December 2021, with limited support for eligible customers until June 2022. These notes describe the original Docker deployment on my Mac. They assume you already have the matching sandbox bundle. Keep this old environment isolated from other machines.

## Why run a cluster on a laptop?

Running a distributed data platform on a single computer may seem a little odd. If all you need to demonstrate is how to interact with Hive, how quickly you can process a few million rows is of little consequence. Having the Hortonworks Data Platform (HDP) on a laptop also means you can run the demonstration without access to a production environment.

## Docker Desktop

The first thing to check was how much memory Docker could use. I allowed 14 GB in Docker Desktop under *Preferences → Resources → Advanced*. This was the allocation for the Docker virtual machine, shared by the containers.

![Docker Desktop with 14 GB of memory allocated to the virtual machine](images/DockerConfigMem.png)

The HDP image alone occupied 27.5 GB on my machine. The accompanying proxy image took another 109 MB. It was worth checking the available disk space before starting the download.

## Deploying the sandbox

Cloudera supplied a versioned deployment script in the Docker bundle. From the unpacked directory I checked that the Docker daemon was running and identified the script supplied with that release.

```bash
docker version
ls docker-deploy-*.sh
```

The original command was `sh ./docker-deploy-VERSION.sh`, replacing `VERSION` with the version in the filename. The script retrieved the images and configured the network and port mappings. It depended on the corresponding images still being available.

There were two containers to look for in the output of `docker ps`, or in Docker Desktop.

![Docker Desktop showing sandbox-proxy and sandbox-hdp running](images/DockerRunning.png)

- `sandbox-hdp` ran the HDP services.
- `sandbox-proxy` exposed the ports used to access them from the Mac.

## Connecting from the Mac

The sandbox used a hostname. I added the following entry to `/etc/hosts` on the Mac so that the name resolved to the local machine.

```text
127.0.0.1 sandbox-hdp.hortonworks.com
```

With the proxy publishing SSH on port 2222, I could then connect using the sandbox account.

```bash
ssh -p 2222 maria_dev@sandbox-hdp.hortonworks.com
```

If the hostname resolves but the connection fails, check the published ports with `docker port sandbox-proxy`. The HDP container can be running while the proxy is stopped.

## Stopping and restarting

Given the memory allocation, I had little incentive to leave the sandbox running between sessions. I stopped the proxy first and started it last.

```bash
docker stop sandbox-proxy sandbox-hdp
```

The next time I needed the sandbox I could reuse the existing containers.

```bash
docker start sandbox-hdp sandbox-proxy
docker ps
```

Starting the containers is quicker than deploying the images again. Allow the services inside HDP time to initialise before trying to run a query.
