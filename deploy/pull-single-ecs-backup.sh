#!/usr/bin/env bash
# Run on the owner's Mac. Keep the encrypted pair outside the server.
set -euo pipefail
umask 077
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
config="$root/.private/deployment/ecs-47-76-36-159/ssh_config"
destination="$root/.private/server-backups/ecs-47-76-36-159"
mkdir -p "$destination"
chmod 700 "$destination"
remote="$(ssh -F "$config" novasite-ecs 'find /srv/novasite-backups -maxdepth 1 -type f -name "paired-*.tar.gz.enc" | sort | tail -1')"
[[ "$remote" =~ ^/srv/novasite-backups/paired-[0-9]{8}T[0-9]{6}Z\.tar\.gz\.enc$ ]] || { printf '%s\n' 'No complete backup found.' >&2; exit 1; }
scp -F "$config" "novasite-ecs:$remote" "novasite-ecs:${remote}.sha256" "$destination/"
name="$(basename "$remote")"
expected="$(awk '{print $1}' "$destination/${name}.sha256")"
actual="$(shasum -a 256 "$destination/$name" | awk '{print $1}')"
[[ "$expected" == "$actual" ]] || { printf '%s\n' 'Backup checksum mismatch.' >&2; exit 1; }
printf '%s\n' "$destination/$name"
