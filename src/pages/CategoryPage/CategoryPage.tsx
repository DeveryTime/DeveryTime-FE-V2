import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import S from "./CategoryPage.styles";

import PostSortMenu from "../../components/posts/PostSortMenu/PostSortMenu";
import PostTable from "../../components/posts/PostTable/PostTable";
import PostTableSkeleton from "../../components/posts/PostTable/PostTableSkeleton";
import PostDetailSkeleton from "../../components/posts/PostDetailSkeleton";
import PostPagination from "../../components/posts/PostPagination/PostPagination";
import PostDetailModal from "../../components/posts/PostDetailModal/PostDetailModal";

import type {
  PostDetailData,
  PostListResponseItem,
  PostSort,
  PostTableItem,
} from "../../types/posts.types";
import PAGE_SIZE from "../../constants/pagination";
import postsApi from "../../api/posts.api";
import profileApi from "../../api/profile/profile.api";
import { checkLoginStatus } from "../../api/authSession";

const SESSION_CHECK_ERROR_MESSAGE =
  "로그인 상태를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.";

interface CategoryPageProps {
  categoryId: number;
  categoryName: string;
}

const CategoryPage = ({
  categoryId,
  categoryName,
}: CategoryPageProps) => {
  const navigate = useNavigate();
  // 정렬, 페이지, 게시글 상세 조회 상태를 관리한다.
  const [selectedSort, setSelectedSort] =
    useState<PostSort>("likeCount,desc");
  const [pagination, setPagination] = useState({ categoryId, page: 1 });
  const currentPage =
    pagination.categoryId === categoryId ? pagination.page : 1;
  const [posts, setPosts] = useState<PostTableItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPost, setSelectedPost] = useState<PostDetailData | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const detailRequestId = useRef(0);
  const [isCheckingWriteSession, setIsCheckingWriteSession] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  // 카테고리, 정렬 기준, 페이지가 바뀌면 서버 목록을 다시 조회한다.
  useEffect(() => {
    let isActive = true;

    const fetchCategoryPosts = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await postsApi.getPosts({
          page: currentPage - 1,
          size: PAGE_SIZE,
          sort: selectedSort,
          categoryId,
        });

        if (!isActive) {
          return;
        }

        setPosts(
          response.content.map(
            (post: PostListResponseItem, index: number) => ({
              id: post.id,
              number: response.number * response.size + index + 1,
              category: post.categoryName,
              title: post.title,
              createdAt: post.createdAt,
            }),
          ),
        );
        const nextTotalPages = Math.max(1, response.totalPages);
        setTotalPages(nextTotalPages);
        setTotalElements(response.totalElements);
        setPagination({
          categoryId,
          page: Math.min(currentPage, nextTotalPages),
        });
      } catch {
        if (isActive) {
          setError("카테고리 게시글을 불러오지 못했습니다.");
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    };

    void fetchCategoryPosts();

    return () => {
      isActive = false;
    };
  }, [categoryId, currentPage, reloadKey, selectedSort]);

  const handlePostClick = async (postId: number) => {
    // 선택한 게시글과 현재 사용자의 정보를 함께 조회한다.
    // localStorage 토큰 존재 여부는 인가 기준이 아니므로, 로그인 여부는 서버 세션(checkLoginStatus)으로 확인한다.
    const requestId = ++detailRequestId.current;
    setIsDetailLoading(true);
    setDetailError(null);
    setSessionError(null);

    try {
      let isLoggedIn: boolean;
      try {
        isLoggedIn = await checkLoginStatus();
      } catch {
        if (requestId === detailRequestId.current) {
          setDetailError(SESSION_CHECK_ERROR_MESSAGE);
        }
        return;
      }

      if (requestId !== detailRequestId.current) return;
      if (!isLoggedIn) {
        navigate("/login");
        return;
      }

      const profile = await profileApi.getMyProfile();
      if (requestId !== detailRequestId.current) return;
      const postDetail = await postsApi.getPost(postId);
      if (requestId !== detailRequestId.current) {
        return;
      }

      setCurrentUserId(profile.id);
      setSelectedPost(postDetail);
    } catch {
      if (requestId !== detailRequestId.current) {
        return;
      }

      setDetailError("게시글 상세 정보를 불러오지 못했습니다.");
    } finally {
      if (requestId === detailRequestId.current) {
        setIsDetailLoading(false);
      }
    }
  };

  // 글쓰기 이동 전 서버 세션을 확인한다.
  const handleWriteClick = async () => {
    if (isCheckingWriteSession) return;

    setIsCheckingWriteSession(true);
    setSessionError(null);

    try {
      const isLoggedIn = await checkLoginStatus();
      navigate(isLoggedIn ? "/posts/new" : "/login");
    } catch {
      setSessionError(SESSION_CHECK_ERROR_MESSAGE);
    } finally {
      setIsCheckingWriteSession(false);
    }
  };

  //게시글 삭제 함수
  const handlePostDelete = async (postId: number) => {
    // 삭제 성공 후 목록과 페이지 데이터를 갱신한다.
    try {
      await postsApi.deletePost(postId);
      setPosts((currentPosts) =>
        currentPosts.filter((post) => post.id !== postId),
      );
      setSelectedPost(null);
      setReloadKey((current) => current + 1);
    } catch {
      setDetailError("게시글을 삭제하지 못했습니다.");
    }
  };

  //수정 성공한 후에 상태 갱신하는 로직
  const handlePostUpdate = (postId: number, title: string, content: string) => {
    // 수정된 제목과 본문을 목록과 상세 모달에 반영한다.
    setPosts((currentPage) =>
      currentPage.map((currentPost) =>
        currentPost.id === postId ? { ...currentPost, title } : currentPost,
      ),
    );

    setSelectedPost((currentPost) =>
      currentPost && currentPost.id === postId
        ? { ...currentPost, title, content }
        : currentPost,
    );
  };

  return (
    <S.PageContainer>
      <S.SortMenuArea>
        <PostSortMenu
          selectedSort={selectedSort}
          onChange={(sort) => {
            setSelectedSort(sort);
            setPagination({ categoryId, page: 1 });
          }}
        />
      </S.SortMenuArea>

      <S.Content>
        <S.ContentHeader>
          <S.Title>{categoryName}</S.Title>
          <S.WriteButton
            type="button"
            onClick={() => void handleWriteClick()}
            disabled={isCheckingWriteSession}
          >
            글쓰기
          </S.WriteButton>
        </S.ContentHeader>
        {sessionError && <p role="alert">{sessionError}</p>}
        <S.Description>{categoryName} 게시판입니다.</S.Description>
        <S.CategoryMeta>게시글 {totalElements}개</S.CategoryMeta>

        {isLoading && <PostTableSkeleton />}
        {error && <p role="alert">{error}</p>}

        {!isLoading && !error && posts.length > 0 ? (
          <PostTable posts={posts} onPostClick={handlePostClick} />
        ) : (
          !isLoading &&
          !error && (
            <S.EmptyMessage role="status">
              아직 등록된 게시글이 없습니다.
            </S.EmptyMessage>
          )
        )}

        {isDetailLoading && <PostDetailSkeleton />}
        {detailError && <p role="alert">{detailError}</p>}

        {selectedPost && currentUserId !== null && (          <PostDetailModal
            key={selectedPost.id}
            post={selectedPost}
            currentUserId={currentUserId}
            isMyPost={selectedPost.writerId === currentUserId}
            onClose={() => {
              detailRequestId.current += 1;
              setSelectedPost(null);
              setIsDetailLoading(false);
            }}
            onDelete={handlePostDelete}
            onUpdate={handlePostUpdate}
          />
        )}

        {!isLoading && !error && (
          <PostPagination
            currentPage={currentPage}
            totalPages={totalPages}
            onChange={(page) => setPagination({ categoryId, page })}
          />
        )}
      </S.Content>
    </S.PageContainer>
  );
};

export default CategoryPage;
