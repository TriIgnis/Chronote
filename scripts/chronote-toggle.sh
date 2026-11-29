#!/bin/sh
# Trigger the running Chronote plugin. Override the port if changed in settings.
port="${CHRONOTE_PORT:-51235}"
curl -fsS --max-time 2 "http://127.0.0.1:${port}/toggle" >/dev/null
