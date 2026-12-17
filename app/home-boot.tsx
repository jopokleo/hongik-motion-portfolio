'use client';
import {useEffect} from 'react';
export default function HomeBoot(){useEffect(()=>{document.body.dataset.page='home';const script=document.createElement('script');script.src='/assets/app.js?v='+__APP_REVISION__;script.async=false;document.body.appendChild(script);return()=>{script.remove();delete document.body.dataset.page;};},[]);return null;}
