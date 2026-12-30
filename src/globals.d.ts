/// <reference types="vite/client" />
declare const firebase: any;
declare const google: any;
declare const tailwind: any;
// Loose typing for legacy DOM code; tighten gradually
interface HTMLElement { [key: string]: any }
interface Element { [key: string]: any }
interface EventTarget { [key: string]: any }
