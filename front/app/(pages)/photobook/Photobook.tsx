"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { photoAnchor } from "@/app/lib/media";
import { maruburi_bold } from "@/app/lib/localfont";
import {
  CircleHelp,
  ArrowUpRight,
  Minus,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCcw,
  CornerDownLeft,
} from "lucide-react";
import type { PhotobookImage } from "@/app/lib/public-data";
import { createScene, type Atlas, type Status } from "./scene";
import styles from "./photobook.module.css";

type Post = { postId: string; title: string; images: PhotobookImage[] };
const countries = new Intl.DisplayNames(["en"], { type: "region" });
function place(photo: PhotobookImage) {
  return [photo.city, photo.country && countries.of(photo.country)]
    .filter(Boolean)
    .join(", ");
}
async function read<T>(name: string, signal: AbortSignal): Promise<T> {
  const response = await fetch("/data/" + name + ".json", { signal });
  if (!response.ok) throw Error(name);
  return response.json();
}

export default function Photobook() {
  const [help, setHelp] = useState(false);
  const [status, setStatus] = useState<Status>();
  const [posts, setPosts] = useState<Post[]>();
  const [error, setError] = useState(false);
  const [bookError, setBookError] = useState(false);
  const [retry, setRetry] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const needsBook = !!status?.selected;
  useEffect(() => {
    if (!needsBook || posts) return;
    const controller = new AbortController();
    setBookError(false);
    read<Post[]>("photobook_images", controller.signal)
      .then(setPosts)
      .catch(() => {
        if (!controller.signal.aborted) setBookError(true);
      });
    return () => controller.abort();
  }, [needsBook, posts, retry]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus(undefined);
    setError(false);
    async function init() {
      const atlas = await read<Atlas>("photobook_atlas", signal);
      if (!atlas.pages.length) {
        setPosts([]);
        return;
      }
      const first = new window.Image();
      first.src = atlas.pages[0].src;
      await first.decode();
      if (!signal.aborted && canvas.current)
        scene.current = createScene(canvas.current, atlas, first, setStatus);
    }
    init().catch(() => {
      if (!signal.aborted) setError(true);
    });
    return () => {
      controller.abort();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [retry]);

  const selected = status?.selected;
  const entry = useMemo(() => {
    if (!selected) return;
    for (const post of posts ?? []) {
      const photo = post.images.find((i) => i.imageSrc === selected);
      if (!photo) continue;
      const anchor = photoAnchor(selected);
      return {
        location: place(photo),
        title: post.title,
        href: "/" + post.postId + (anchor ? "#" + anchor : ""),
      };
    }
  }, [posts, selected]);
  return (
    <section className={styles.book} aria-label="Photobook">
      <h1 className="sr-only">Photobook</h1>
      <nav
        className={`${styles.tools} ${styles.views}`}
        aria-label="사진집 보기"
      >
        <button type="button" aria-pressed="true" disabled>
          <Orbit size={15} /> Color
        </button>
      </nav>
      {error ? (
        <div className={styles.notice}>
          사진을 불러오지 못했어요.{" "}
          <button onClick={() => setRetry((n) => n + 1)}>다시 시도</button>
        </div>
      ) : posts?.length === 0 ? (
        <p className={styles.notice}>표시할 사진이 없어요.</p>
      ) : (
        <>
          <canvas
            ref={canvas}
            tabIndex={0}
            aria-label="색상으로 배치된 여행 사진. 드래그 또는 방향키로 회전, 스크롤로 확대, 사진 클릭으로 중앙 확대."
          />
          {status?.empty && (
            <p className={styles.shortcuts}>
              'b' 뒤돌기
              <br />
              'r' 초기 화면으로
            </p>
          )}
          {(status?.failed || (status?.selected && bookError)) && (
            <button
              className={styles.warning}
              onClick={() => setRetry((n) => n + 1)}
            >
              일부 사진 다시 불러오기
            </button>
          )}
          {entry && (
            <Link
              href={entry.href}
              prefetch={false}
              scroll={false}
              className={`${styles.openPost} z-10 p-2 rounded-sm bg-button-100/10 backdrop-blur-2xl hover:bg-button-100/50 transition-filter duration-300`}
              aria-label={`글에서 보기 · ${entry.title}`}
              title={entry.title}
            >
              <ArrowUpRight size={13} />
            </Link>
          )}
          {entry?.location && (
            <p
              className={`${styles.location} ${maruburi_bold.className}`}
              aria-live="polite"
            >
              {entry.location}
            </p>
          )}
          <div className={styles.bottom}>
            {help && (
              <div className={styles.help}>
                <b>Color</b>
                <p>
                  둘레는 색조, 높이는 명도, 중심축에서 바깥으로 갈수록 채도가
                  높아져요.
                </p>
                <p>
                  드래그로 회전하고 스크롤이나 두 손가락으로 확대하세요.
                  160%부터는 그 자리에서 둘러볼 수 있어요.
                </p>
                <p>
                  사진을 누르면 중앙으로 확대돼요. Shift + 드래그로 이동하고 R로
                  처음 시점으로 돌아오세요.
                </p>
              </div>
            )}
            <div className={styles.tools}>
              <button
                aria-label={status?.spin ? "회전 멈추기" : "자동 회전"}
                data-tooltip="Space"
                aria-pressed={status?.spin}
                onClick={() => scene.current?.toggle()}
              >
                {status?.spin ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button
                aria-label="시점 초기화"
                data-tooltip="R"
                onClick={() => scene.current?.home()}
              >
                <RotateCcw size={16} />
              </button>
              {status?.inside && (
                <button
                  aria-label="뒤돌기"
                  data-tooltip="B"
                  onClick={() => scene.current?.turn()}
                >
                  <CornerDownLeft size={16} />
                </button>
              )}
              <button
                aria-label="축소"
                data-tooltip="−"
                onClick={() => scene.current?.zoom(0.8)}
              >
                <Minus size={16} />
              </button>
              <output>{status?.zoom ?? 100}%</output>
              <button
                aria-label="확대"
                data-tooltip="+"
                onClick={() => scene.current?.zoom(1.25)}
              >
                <Plus size={16} />
              </button>
              <button
                aria-label="조작법"
                data-tooltip="조작법"
                aria-expanded={help}
                onClick={() => setHelp(!help)}
              >
                <CircleHelp size={16} />
              </button>
            </div>
          </div>
        </>
      )}
      {!error && !status && posts?.length !== 0 && (
        <p className={styles.notice} role="status">
          사진 불러오는 중…
        </p>
      )}
    </section>
  );
}
