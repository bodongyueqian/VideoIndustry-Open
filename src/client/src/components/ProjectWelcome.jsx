// @doc docs/product/features/project-welcome.md
import React from 'react';
import { ArrowUpRight, FolderOpen } from 'lucide-react';
import logo from '../assets/logo.png';
import './ProjectWelcome.css';

export default function ProjectWelcome({ loading, error, onOpen }) {
  return (
    <main className="project-welcome" aria-labelledby="welcome-title">
      <div className="project-welcome__grid" aria-hidden="true" />
      <div className="project-welcome__orbit" aria-hidden="true" />
      <section className="project-welcome__content">
        <img className="project-welcome__logo" src={logo} alt="" width="420" height="280" />
        <h1 id="welcome-title">VideoIndustry</h1>
        <button className="project-welcome__open" type="button" disabled={loading} onClick={onOpen}>
          <FolderOpen size={20} strokeWidth={1.6} aria-hidden="true" />
          <span>{loading ? '正在打开项目…' : '打开项目'}</span>
          <ArrowUpRight size={18} strokeWidth={1.6} aria-hidden="true" />
        </button>
        <div className="project-welcome__status" role="status">{error || (loading ? '正在读取项目数据…' : '')}</div>
      </section>
      <div className="project-welcome__signature" aria-hidden="true"><span />从数据到画面<span /></div>
    </main>
  );
}
