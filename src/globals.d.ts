/// <reference types="vite/client" />
declare const firebase: any;
declare const google: any;
declare const tailwind: any;
// Purane DOM code ke liye dheeli typing; baad mein dheere-dheere strict karein
interface HTMLElement { [key: string]: any }
interface Element { [key: string]: any }
interface EventTarget { [key: string]: any }
