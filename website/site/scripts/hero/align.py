import cv2, numpy as np
R = cv2.imread('moodboard/_src/H_render.png', cv2.IMREAD_GRAYSCALE).astype(np.float32)
T = cv2.imread('moodboard/_src/tex_qr.png', cv2.IMREAD_GRAYSCALE).astype(np.float32)
src = np.float32([[0,0],[1000,0],[1000,1300],[0,1300]])
dst = np.float32([[847,380],[1085,345],[1120,650],[885,705]])
H_tex2r = cv2.getPerspectiveTransform(src, dst)
Tw = cv2.warpPerspective(T, H_tex2r, (1920,1080))
W = np.eye(3, dtype=np.float32)
mask = np.zeros(R.shape, np.uint8)
cv2.fillConvexPoly(mask, np.int32([[870,400],[1065,370],[1095,630],[900,680]]), 1)
# normalise both
Rb = cv2.GaussianBlur(R,(0,0),1.5); Tb = cv2.GaussianBlur(Tw,(0,0),1.5)
crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 500, 1e-7)
cc, W = cv2.findTransformECC(Rb, Tb, W, cv2.MOTION_HOMOGRAPHY, crit, mask, 5)
print('cc', cc)
# W maps render coords -> prewarped coords; tex->render = inv(W) @ H_tex2r
Hn = np.linalg.inv(W) @ H_tex2r; Hn/=Hn[2,2]
print('tex->render corners', cv2.perspectiveTransform(src.reshape(-1,1,2), Hn).reshape(-1,2).round(1).tolist())
np.save('scripts/hero/H_tex2render.npy', Hn)
# check overlay
warped = cv2.warpPerspective(cv2.imread('moodboard/_src/tex_qr.png'), Hn, (1920,1080))
img = cv2.imread('moodboard/_src/H_render.png')
blend = cv2.addWeighted(img, 0.5, warped, 0.5, 0)
cv2.imwrite('_work/align_check.png', blend[300:760, 780:1180])
