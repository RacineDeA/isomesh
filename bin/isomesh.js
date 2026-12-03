#!/usr/bin/env node
/* Lancement via npx (npx github:<compte>/isomesh) : les données vont dans ~/.isomesh, le navigateur s'ouvre tout seul. */
const os = require('os'), path = require('path');
if (!process.env.ISOMESH_DATA) process.env.ISOMESH_DATA = path.join(os.homedir(), '.isomesh');
if (!process.argv[2] && process.env.OPEN_BROWSER === undefined) process.env.OPEN_BROWSER = '1';
require('../server/server.js');
