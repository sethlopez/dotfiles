#!/usr/bin/env bash
#
# check.sh - Report what agents/src/build.sh would change, and write nothing.
#
# Usage: check.sh
#
# Exits 1 if a build would change anything or would refuse to.

exec bash "$(dirname "${BASH_SOURCE[0]}")/build.sh" --check
