import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import './skins/arcadia.css';
import { startUpdates } from './lib/appUpdate';

startUpdates();

export default mount(App, { target: document.getElementById('app')! });
