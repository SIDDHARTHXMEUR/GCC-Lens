export const EXAMPLES = [
  {
    id: 'loop-sum',
    title: 'Loop sum',
    lang: 'c',
    lookFor: 'At O0, GCC steps through every iteration; at O3, GCC evaluates the loop into the constant 55.',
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
    lookFor: 'At O0, factorial calls itself recursively; at O2/O3, GCC turns tail-style recursion into a flat loop and folds factorial(6) to 720.',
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
    lookFor: 'At O0, nested loops and branches appear as distinct blocks in the Graph; at O3, GCC simplifies main and streamlines pointer loops.',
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
    lookFor: 'Triple-nested loops create a rich multi-cycle Graph at O0; at O3, GCC unrolls inner loops and eliminates redundant memory reads.',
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
    lookFor: 'At O0, compute calls square twice; at O3, GCC pastes square directly inside compute and folds main to return 25.',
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
    lookFor: 'At O0, arithmetic on constants runs on the CPU; at O3, Preprocess replaces SCALE and GCC collapses all math to return 100.',
    code: `#define SCALE 4

int main() {
    int a = 10 + 20 * 3;
    int b = a * SCALE - 80;
    return b / 2;
}`
  }
];
