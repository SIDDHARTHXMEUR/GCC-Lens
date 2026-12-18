export const EXAMPLES = [
  {
    id: 'loop-sum',
    title: 'Loop sum',
    lang: 'c',
    lookFor: 'At -O0, GCC steps through every iteration; at -O3, GCC works out the answer (55) before the program runs.',
    code: `int main() {
    int sum = 0;
    for (int i = 1; i <= 10; i++) {
        sum += i;
    }
    return sum;
}`
  },
  {
    id: 'recursive-factorial',
    title: 'Recursive factorial',
    lang: 'c',
    lookFor: 'At -O0, factorial calls itself repeatedly; at -O2/-O3, GCC turns recursion into a flat loop and folds factorial(6) to 720.',
    code: `int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main() {
    return factorial(6);
}`
  },
  {
    id: 'bubble-sort',
    title: 'Bubble sort',
    lang: 'c',
    lookFor: 'At -O0, nested loops and the if-branch appear clearly in Flow map; at -O3, GCC trims redundant steps.',
    code: `void bubble_sort(int *arr, int n) {
    for (int i = 0; i < n - 1; i++) {
        for (int j = 0; j < n - i - 1; j++) {
            if (arr[j] > arr[j + 1]) {
                int tmp = arr[j];
                arr[j] = arr[j + 1];
                arr[j + 1] = tmp;
            }
        }
    }
}

int main() {
    int nums[5] = {5, 1, 4, 2, 8};
    bubble_sort(nums, 5);
    return nums[0];
}`
  },
  {
    id: 'matrix-multiply',
    title: 'Matrix multiply',
    lang: 'c',
    lookFor: 'Triple-nested loops create multiple cycles in Flow map at -O0; at -O3, GCC unrolls inner loops.',
    code: `void matmul(int a[4][4], int b[4][4], int c[4][4]) {
    for (int i = 0; i < 4; i++) {
        for (int j = 0; j < 4; j++) {
            int sum = 0;
            for (int k = 0; k < 4; k++) {
                sum += a[i][k] * b[k][j];
            }
            c[i][j] = sum;
        }
    }
}

int main() {
    int a[4][4] = {{1, 0, 0, 0}, {0, 1, 0, 0}, {0, 0, 1, 0}, {0, 0, 0, 1}};
    int b[4][4] = {{2, 0, 0, 0}, {0, 2, 0, 0}, {0, 0, 2, 0}, {0, 0, 0, 2}};
    int c[4][4] = {{0}};
    matmul(a, b, c);
    return c[0][0];
}`
  },
  {
    id: 'inlining-demo',
    title: 'Inlining demo',
    lang: 'c',
    lookFor: 'At -O0, compute calls square twice; at -O3, GCC copies square directly into compute and folds main to 25.',
    code: `static int square(int x) {
    return x * x;
}

int compute(int a, int b) {
    return square(a) + square(b);
}

int main() {
    return compute(3, 4);
}`
  },
  {
    id: 'constant-folding',
    title: 'Constant folding demo',
    lang: 'c',
    lookFor: 'At -O0, the CPU runs every multiply and divide; at -O3, Preprocess replaces SCALE and GCC folds all math to 100.',
    code: `#define SCALE 4

int main() {
    int a = 10 + 20 * 3;
    int b = a * SCALE - 80;
    return b / 2;
}`
  },
  {
    id: 'hello-typo',
    title: 'Hello with a typo',
    lang: 'c',
    lookFor: 'Shows a friendly GCC compile error on line 4 (missing semicolon) with the offending line marked in the editor.',
    code: `#include <stdio.h>

int main() {
    printf("Hello, GCC Lens!\\n")
    return 0;
}`
  }
];
