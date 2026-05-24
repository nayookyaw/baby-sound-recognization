"""Keras head architectures for Stage 1 and Stage 2.

Both consume YAMNet embeddings (1024-dim per 0.96-s frame). Stage 1 runs on
a mean-pooled single embedding; Stage 2 uses mean+max pooling -> 2048-dim.
"""
from __future__ import annotations

import tensorflow as tf

EMBED_DIM = 1024


def stage1_head(n_classes: int = 6, hidden: int = 256, dropout: float = 0.3) -> tf.keras.Model:
    inp = tf.keras.Input(shape=(EMBED_DIM,), name="embedding")
    x = tf.keras.layers.Dense(hidden, activation="relu",
                              kernel_regularizer=tf.keras.regularizers.l2(1e-5))(inp)
    x = tf.keras.layers.Dropout(dropout)(x)
    out = tf.keras.layers.Dense(n_classes, activation="softmax", name="probs")(x)
    return tf.keras.Model(inp, out, name="stage1_head")


def stage2_head(n_classes: int = 5, hidden: int = 512, dropout: float = 0.4) -> tf.keras.Model:
    inp = tf.keras.Input(shape=(EMBED_DIM * 2,), name="embedding_mean_max")
    x = tf.keras.layers.Dense(hidden, activation="relu",
                              kernel_regularizer=tf.keras.regularizers.l2(1e-5))(inp)
    x = tf.keras.layers.Dropout(dropout)(x)
    out = tf.keras.layers.Dense(n_classes, activation="softmax", name="probs")(x)
    return tf.keras.Model(inp, out, name="stage2_head")


def pool_stage1(frames: tf.Tensor | "np.ndarray") -> tf.Tensor | "np.ndarray":
    import numpy as np
    if isinstance(frames, tf.Tensor):
        return tf.reduce_mean(frames, axis=0)
    return np.mean(frames, axis=0)


def pool_stage2(frames):
    import numpy as np
    if isinstance(frames, tf.Tensor):
        mean = tf.reduce_mean(frames, axis=0)
        mx = tf.reduce_max(frames, axis=0)
        return tf.concat([mean, mx], axis=-1)
    mean = np.mean(frames, axis=0)
    mx = np.max(frames, axis=0)
    return np.concatenate([mean, mx], axis=-1)
