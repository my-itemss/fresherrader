#!/bin/bash
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
[ -d data/browser ] || npm run setup
npm start
