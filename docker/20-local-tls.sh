#!/bin/sh
set -eu
cd /etc/nginx/tls
umask 077

# Keep the same local certificate across container replacements.
if [ -s localhost.key ] && [ -s localhost.crt ] &&
   openssl x509 -in localhost.crt -checkend 86400 -noout >/dev/null; then
    exit 0
fi

openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 365 \
    -subj '/CN=localhost' \
    -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1,IP:::1' \
    -addext 'basicConstraints=critical,CA:FALSE' \
    -addext 'extendedKeyUsage=serverAuth' \
    -keyout localhost.key.new -out localhost.crt.new
mv localhost.key.new localhost.key
mv localhost.crt.new localhost.crt
